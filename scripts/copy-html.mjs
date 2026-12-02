import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync(".baze-files/outputs", { recursive: true });
copyFileSync("dist-html/index.html", ".baze-files/outputs/리로스쿨-티켓팅-연습.html");
console.log("→ .baze-files/outputs/리로스쿨-티켓팅-연습.html");
