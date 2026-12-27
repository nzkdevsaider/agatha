import { startAgathaServer } from "../server/index";

process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
startAgathaServer();
