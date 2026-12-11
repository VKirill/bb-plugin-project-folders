import { spawn } from "node:child_process";
import type { FileHandle } from "node:fs/promises";
import { userError } from "../../../../user-error";

// Node does not expose rename-no-replace or Darwin *at operations. Pass a duplicate of
// the pinned directory fd to an isolated helper; never pass its pathname.
// Missing Python or dir_fd support is an export failure, not a path fallback.
const SCRIPT = `
import os, stat, sys
op, name, *args = sys.argv[1:]
if not {os.mkdir, os.stat, os.open, os.rename, os.unlink} <= os.supports_dir_fd or os.stat not in os.supports_follow_symlinks or not hasattr(os, 'O_NOFOLLOW'):
    sys.exit(11)
def identity(s):
    return [str(s.st_dev), str(s.st_ino)]
def entry(n):
    return os.stat(n, dir_fd=3, follow_symlinks=False)
def available(n, overwrite):
    try:
        s = entry(n)
    except FileNotFoundError:
        return
    if overwrite != '1' or not stat.S_ISREG(s.st_mode):
        sys.exit(12)
if op == 'directory':
    try:
        os.mkdir(name, dir_fd=3)
    except FileExistsError:
        pass
    s = entry(name)
    if not stat.S_ISDIR(s.st_mode):
        sys.exit(11)
elif op == 'write':
    target, overwrite, *expected = args
    available(target, overwrite)
    flags = os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    flags |= os.O_APPEND if expected else os.O_CREAT | os.O_EXCL
    fd = os.open(name, flags, 0o600, dir_fd=3)
    with os.fdopen(fd, 'wb') as f:
        s = os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or (expected and identity(s) != expected):
            sys.exit(11)
        f.write(sys.stdin.buffer.read())
elif op == 'publish':
    target, overwrite, *expected = args
    available(target, overwrite)
    s = entry(name)
    if not stat.S_ISREG(s.st_mode) or identity(s) != expected:
        sys.exit(11)
    if overwrite == '1':
        os.rename(name, target, src_dir_fd=3, dst_dir_fd=3)
    else:
        import ctypes, errno
        libc = ctypes.CDLL(None, use_errno=True)
        rename_exclusive, flag = ((libc.renameatx_np, 4) if sys.platform == 'darwin'
                                  else (libc.renameat2, 1))
        if rename_exclusive(3, os.fsencode(name), 3, os.fsencode(target), flag) != 0:
            sys.exit(12 if ctypes.get_errno() == errno.EEXIST else 11)
    if identity(entry(target)) != expected:
        sys.exit(11)
elif op == 'discard':
    expected = args
    try:
        s = entry(name)
    except FileNotFoundError:
        print(0, 0)
        sys.exit(0)
    if stat.S_ISREG(s.st_mode) and expected and identity(s) == expected:
        try:
            os.unlink(name, dir_fd=3)
        except FileNotFoundError:
            pass
    print(0, 0)
    sys.exit(0)
else:
    sys.exit(11)
print(*identity(s))
`;

export async function posixAt(
  directory: FileHandle,
  op: "directory" | "write" | "publish" | "discard",
  name: string,
  args: string[] = [],
  bytes?: Buffer,
): Promise<{ dev: bigint; ino: bigint }> {
  return new Promise((resolve, reject) => {
    const child = spawn("/usr/bin/python3", ["-I", "-B", "-S", "-c", SCRIPT, op, name, ...args], {
      env: {}, timeout: 30_000,
      stdio: ["pipe", "pipe", "ignore", directory.fd],
    });
    let result = "";
    let inputFailed = false;
    child.stdout!.setEncoding("utf8").on("data", (part: string) => { result += part; });
    child.on("error", () => reject(userError("srv_export_chunk_failed")));
    child.on("close", (code) => {
      if (process.env.LOG_LEVEL === "debug") console.debug("history-export:posix-at", { op, code });
      const id = /^(\d+) (\d+)$/.exec(result.trim());
      if (code === 0 && !inputFailed && id) resolve({ dev: BigInt(id[1]!), ino: BigInt(id[2]!) });
      else reject(userError(code === 11 ? "srv_export_file_invalid" :
        code === 12 ? "srv_export_target_occupied" : "srv_export_chunk_failed"));
    });
    // An early validation failure can close the pipe before the chunk drains.
    child.stdin!.on("error", () => { inputFailed = true; });
    child.stdin!.end(bytes);
  });
}
