// The check container user has no passwd entry, and Pi Roam asks for its name at start.
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";

try {
  os.userInfo();
} catch {
  os.userInfo = (() => ({
    uid: process.getuid!(),
    gid: process.getgid!(),
    username: "check",
    homedir: os.homedir(),
    shell: null,
  })) as unknown as typeof os.userInfo;
  syncBuiltinESMExports();
}
