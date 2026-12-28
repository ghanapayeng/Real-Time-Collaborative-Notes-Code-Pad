export const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export const roomURL = (id) => location.href.split("#")[0] + "#" + id;
export function parseCode(input) {
  const encoded = input.trim().split("/invite/").pop();
  const value = JSON.parse(atob(encoded));
  if (
    !/^[a-f0-9]{24}$/.test(value.room) ||
    !["offer", "answer"].includes(value.type) ||
    typeof value.sdp !== "string"
  )
    throw Error("Invalid invite or reply");
  return value;
}
export function connect(room, actor, receive, update) {
  const bus =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel("folio-" + room)
      : null;
  const seen = new Set(),
    links = new Set();
  let pending;
  const signal = typeof WebSocket === "function" ? new WebSocket("wss://broker.hivemq.com:8884/mqtt") : null;
  const topic = "folio/v1/" + room;
  let joined = false;
  let localOffer = null;
  const signalingQueue = [];
  if (signal) {
    signal.onopen = () => {
      signal.send(JSON.stringify({type:"subscribe",topics:[topic]}));
      joined = true;
      update("Waiting for peers");
      while(signalingQueue.length) signal.send(signalingQueue.shift());
      if(localOffer) publishOffer(localOffer);
    };
    signal.onmessage = async event => {
      try {
        const packet=JSON.parse(event.data);
        if(packet.topic!==topic || !packet.payload) return;
        const msg=JSON.parse(packet.payload);
        if(msg.actor===actor || !msg.desc) return;
        if(msg.type==='offer' && !pending){
          const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
          pending=pc; pc.ondatachannel=e=>attach(e.channel);
          await pc.setRemoteDescription(msg.desc);
          await pc.setLocalDescription(await pc.createAnswer());
          await waitIce(pc);
          signal.send(JSON.stringify({type:'publish',topic,payload:JSON.stringify({actor,type:'answer',desc:pc.localDescription.toJSON()})}));
        } else if(msg.type==='answer' && pending?.signalingState==='have-local-offer') await pending.setRemoteDescription(msg.desc);
      } catch {}
    };
    signal.onclose=()=>update('Local editing · signaling unavailable');
  }
  function publishOffer(desc){
    const wire=JSON.stringify({type:'publish',topic,payload:JSON.stringify({actor,type:'offer',desc})});
    if(signal?.readyState===WebSocket.OPEN)signal.send(wire);else signalingQueue.push(wire);
  }
  function waitIce(pc){return pc.iceGatheringState==='complete'?Promise.resolve():new Promise(resolve=>{const timeout=setTimeout(resolve,4000);pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timeout);resolve()}}})}
  function relay(data, source) {
    if (!data || typeof data.key !== "string" || seen.has(data.key)) return;
    seen.add(data.key);
    if (seen.size > 4096) seen.delete(seen.values().next().value);
    if (source !== bus) bus?.postMessage(data);
    for (const link of links)
      if (link !== source && link.readyState === "open") link.enqueue(data);
    if (source && data.actor !== actor) receive(data);
  }
  const send = (payload) => relay({ ...payload, key: token(), actor });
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
      update("Peer disconnected");
    };
  }
  async function pair(code) {
    if(!code){
      const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      pending=pc;attach(pc.createDataChannel('pad'));
      await pc.setLocalDescription(await pc.createOffer()); await waitIce(pc);
      localOffer=pc.localDescription.toJSON(); if(joined)publishOffer(localOffer);
      return '';
    }
    if (code && code.room !== room)
      throw Error("Open the invitation in the correct pad.");
    if (code?.type === "answer") {
      if (!pending || pending.signalingState !== "have-local-offer")
        throw Error("Create an invite first.");
      await pending.setRemoteDescription(code);
      return "";
    }
    if (pending?.signalingState === "have-local-offer") pending.close();
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pending = pc;
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") {
        pc.close();
        update("Connection failed. Try another network or a new invite.");
      }
    };
    if (code) {
      pc.ondatachannel = (e) => attach(e.channel);
      await pc.setRemoteDescription(code);
    } else attach(pc.createDataChannel("pad"));
    await pc.setLocalDescription(
      code ? await pc.createAnswer() : await pc.createOffer(),
    );
    await waitIce(pc);
    const result = btoa(
      JSON.stringify({ ...pc.localDescription.toJSON(), room }),
    );
    return code || location.protocol === "file:"
      ? result
      : roomURL(room) + "/invite/" + result;
  }
  return { send, pair };
}
