export const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export const roomURL = (id) => location.href.split("#")[0] + "#" + id;
export function connect(room, actor, receive, update) {
  const bus =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel("folio-" + room)
      : null;
  const seen = new Set(),
    links = new Set();
  function relay(data, source) {
    if (!data || typeof data.key !== "string" || seen.has(data.key)) return;
    seen.add(data.key);
    if (seen.size > 4096) seen.delete(seen.values().next().value);
    if (source !== bus) bus?.postMessage(data);
    for (const link of links)
      if (link !== source && link.readyState === "open") link.enqueue(data);
    if (source && data.actor !== actor) receive(data);
  }
  let fallback = () => {};
  const send = (payload) => {
    const packet = { ...payload, key: token(), actor };
    relay(packet);
    fallback(packet);
  };
  if (bus) bus.onmessage = (e) => relay(e.data, bus);
  function attach(channel) {
    let buffer = "";
    const queue = [];
    channel.bufferedAmountLowThreshold = 128 * 1024;
    function pump() {
      while (
        queue.length &&
        channel.readyState === "open" &&
        channel.bufferedAmount < 256 * 1024
      )
        channel.send(queue.shift());
    }
    channel.onbufferedamountlow = pump;
    channel.enqueue = (data) => {
      const serialized = JSON.stringify(data);
      for (let i = 0; i < serialized.length; i += 8000) {
        let part = serialized.slice(i, i + 8000);
        if (/[\uD800-\uDBFF]$/.test(part)) {
          part = part.slice(0, -1);
          i--;
        }
        queue.push("+" + part);
      }
      queue.push(".");
      pump();
    };
    channel.onmessage = ({ data }) => {
      if (typeof data !== "string" || buffer.length > 16000000)
        return channel.close();
      if (data !== ".") {
        buffer += data.slice(1);
        return;
      }
      try {
        relay(JSON.parse(buffer), channel);
      } catch {
        channel.close();
      }
      buffer = "";
    };
    channel.onopen = () => {
      links.add(channel);
      update("Connected");
      send({ hello: true });
    };
    channel.onclose = () => {
      links.delete(channel);
      update(links.size ? "Connected" : "Waiting for peers");
    };
  }
  let started = false;
  async function start() {
    if (started) return;
    started = true;
    update("Finding peers…");
    try {
      const enc = new TextEncoder();
      const digest = async (value) =>
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", enc.encode(value)),
        );
      const topic =
        "folio/v2/" +
        Array.from(await digest("topic:" + room), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("");
      const key = await crypto.subtle.importKey(
        "raw",
        await digest("signal:" + room),
        "AES-GCM",
        false,
        ["encrypt", "decrypt"],
      );
      if (!window.mqtt)
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src =
            "https://cdn.jsdelivr.net/npm/mqtt@5.10.4/dist/mqtt.min.js";
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
      const client = window.mqtt.connect("wss://broker.hivemq.com:8884/mqtt", {
        reconnectPeriod: 4000,
        connectTimeout: 12000,
        queueQoSZero: false,
      });
      const peers = new Map();
      const active = new Map();
      const fragments = new Map();
      const relaySource = {};
      fallback = async (packet) => {
        if (!client.connected) return;
        for (const [remote, last] of active)
          if (Date.now() - last > 25000) active.delete(remote);
        if (
          links.size &&
          !packet.revision &&
          !packet.request &&
          !packet.hello &&
          [...active.keys()].every(
            (remote) => peers.get(remote)?.connectionState === "connected",
          )
        )
          return;
        const encoded = JSON.stringify(packet);
        const total = Math.ceil(encoded.length / 7000);
        for (let i = 0; i < total; i++) {
          await publish(packet.to, null, {
            id: packet.key,
            i,
            total,
            text: encoded.slice(i * 7000, (i + 1) * 7000),
          });
        }
      };
      async function publish(to, desc, part) {
        if (!client.connected) return;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = enc.encode(
          JSON.stringify({ from: actor, to, desc, part, time: Date.now() }),
        );
        const bytes = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          key,
          data,
        );
        client.publish(
          topic,
          btoa(String.fromCharCode(...iv, ...new Uint8Array(bytes))),
        );
      }
      function drop(remote, pc) {
        if (peers.get(remote) === pc) peers.delete(remote);
        pc.close();
      }
      async function negotiate(remote, offer) {
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });
        peers.set(remote, pc);
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "failed") drop(remote, pc);
        };
        setTimeout(() => {
          if (pc.connectionState !== "connected") drop(remote, pc);
        }, 30000);
        let sent = false;
        const signal = () => {
          if (sent || !pc.localDescription || peers.get(remote) !== pc) return;
          sent = true;
          publish(remote, pc.localDescription.toJSON());
        };
        pc.onicecandidate = (e) => {
          if (!e.candidate) signal();
        };
        try {
          if (offer) {
            pc.ondatachannel = (e) => attach(e.channel);
            await pc.setRemoteDescription(offer);
          } else attach(pc.createDataChannel("pad"));
          await pc.setLocalDescription(
            offer ? await pc.createAnswer() : await pc.createOffer(),
          );
          if (pc.iceGatheringState === "complete") signal();
          else setTimeout(signal, 5000);
        } catch {
          drop(remote, pc);
        }
      }
      client.on("message", async (name, payload) => {
        if (name !== topic || payload.length > 64000) return;
        try {
          const bytes = Uint8Array.from(
            atob(new TextDecoder().decode(payload)),
            (c) => c.charCodeAt(0),
          );
          const decoded = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: bytes.slice(0, 12) },
            key,
            bytes.slice(12),
          );
          const { from, to, desc, part, time } = JSON.parse(
            new TextDecoder().decode(decoded),
          );
          if (
            from === actor ||
            !/^[a-f0-9]{24}$/.test(from) ||
            (to && to !== actor) ||
            Math.abs(Date.now() - time) > 120000
          )
            return;
          active.set(from, Date.now());
          if (part) {
            const { id, i, total, text } = part;
            if (
              seen.has(id) ||
              !Number.isInteger(total) ||
              total < 1 ||
              total > 2300 ||
              !Number.isInteger(i) ||
              i < 0 ||
              i >= total ||
              typeof text !== "string"
            )
              return;
            if (!fragments.has(id)) {
              if (fragments.size >= 64) return;
              fragments.set(id, new Map());
              setTimeout(() => fragments.delete(id), 30000);
            }
            const parts = fragments.get(id);
            parts.set(i, text);
            if (parts.size === total) {
              fragments.delete(id);
              const packet = JSON.parse(
                Array.from({ length: total }, (_, j) => parts.get(j)).join(""),
              );
              if (packet.actor === from && packet.key === id) {
                if (!links.size) update("Encrypted relay");
                relay(packet, relaySource);
              }
            }
            return;
          }
          const pc = peers.get(from);
          if (!desc) {
            if (pc) return;
            if (actor < from) await negotiate(from);
            else if (!to) await publish(from);
          } else if (desc.type === "offer" && from < actor && !pc)
            await negotiate(from, desc);
          else if (
            desc.type === "answer" &&
            pc?.signalingState === "have-local-offer"
          )
            await pc.setRemoteDescription(desc);
        } catch {
          /* Ignore unrelated or invalid public broker traffic. */
        }
      });
      client.on("connect", () =>
        client.subscribe(topic, (err, grants) => {
          if (err || grants?.[0]?.qos === 128)
            return update("Sharing unavailable");
          update(links.size ? "Connected" : "Waiting for peers");
          publish();
          send({ hello: true });
        }),
      );
      client.on("error", () => update("Sharing unavailable"));
      client.on("offline", () => update("Reconnecting…"));
      setInterval(() => publish(), 10000);
    } catch {
      started = false;
      update("Sharing unavailable");
    }
  }
  return { send, start };
}
