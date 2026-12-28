import "./build.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(readFileSync("index.html"));
}).listen(5173, "127.0.0.1", () => console.log("http://127.0.0.1:5173"));
