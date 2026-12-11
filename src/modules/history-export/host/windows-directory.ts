import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import path from "node:path";
import { userError } from "../../../../user-error";

// Node exposes neither root-relative opens nor handle-relative rename/delete on Windows.
// Keep a single idle-reaped PowerShell worker so Add-Type compiles once per process
// instead of spawning csc.exe on every chunk or directory check. Pass data on stdin only.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class ArchiveAt {
    [StructLayout(LayoutKind.Sequential)] struct Unicode {
        public ushort length, maximum; public IntPtr buffer;
    }
    [StructLayout(LayoutKind.Sequential)] struct Attributes {
        public int size; public IntPtr root, name; public uint flags; public IntPtr security, qos;
    }
    [StructLayout(LayoutKind.Sequential)] struct Status { public IntPtr code, info; }
    [StructLayout(LayoutKind.Sequential)] struct Info {
        public uint attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME creation, access, write;
        public uint volume, sizeHi, sizeLo, links, indexHi, indexLo;
    }
    [DllImport("kernel32", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr sa, uint disp, uint flags, IntPtr template);
    [DllImport("kernel32", SetLastError=true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle h, out Info i);
    [DllImport("ntdll")] static extern int NtCreateFile(out SafeFileHandle h, uint access,
        ref Attributes attrs, out Status io, IntPtr allocation, uint fileAttrs, uint share,
        uint disposition, uint options, IntPtr ea, uint eaLength);
    [DllImport("ntdll")] static extern int NtSetInformationFile(SafeFileHandle h,
        out Status io, IntPtr info, uint length, int infoClass);
    const uint DirAccess = 0x1000a0, Reparse = 0x200000;
    static string Id(SafeFileHandle h, bool directory) {
        Info i;
        if (!GetFileInformationByHandle(h, out i) || (i.attributes & 0x400) != 0 ||
            ((i.attributes & 0x10) != 0) != directory) throw new IOException("invalid");
        ulong inode = ((ulong)i.indexHi << 32) | i.indexLo;
        if (inode == 0) throw new IOException("invalid");
        return i.volume + ":" + inode;
    }
    static SafeFileHandle Child(SafeFileHandle parent, string name, bool directory, uint disp, uint access, uint share) {
        IntPtr chars = Marshal.StringToHGlobalUni(name);
        IntPtr str = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Unicode)));
        try {
            var u = new Unicode { length=checked((ushort)(name.Length*2)), maximum=checked((ushort)(name.Length*2+2)), buffer=chars };
            Marshal.StructureToPtr(u, str, false);
            var a = new Attributes { size=Marshal.SizeOf(typeof(Attributes)), root=parent.DangerousGetHandle(), name=str, flags=0x40 };
            SafeFileHandle h; Status io;
            int rc = NtCreateFile(out h, access,
                ref a, out io, IntPtr.Zero, 0, share, disp,
                Reparse | 0x20u | (directory ? 1u : 0x40u), IntPtr.Zero, 0);
            GC.KeepAlive(parent);
            if (rc < 0) throw new IOException("open failed");
            return h;
        } finally { Marshal.FreeHGlobal(str); Marshal.FreeHGlobal(chars); }
    }
    static void Publish(SafeFileHandle file, SafeFileHandle dir, string target, bool replace) {
        // FILE_RENAME_INFORMATION: BOOLEAN, aligned HANDLE, ULONG, inline WCHARs.
        byte[] name = System.Text.Encoding.Unicode.GetBytes(target);
        int start = 2*IntPtr.Size+4, size = start+name.Length;
        IntPtr data = Marshal.AllocHGlobal(size);
        try {
            Marshal.Copy(new byte[size],0,data,size);
            Marshal.WriteByte(data,replace ? (byte)1 : (byte)0);
            Marshal.WriteIntPtr(data,IntPtr.Size,dir.DangerousGetHandle());
            Marshal.WriteInt32(data,2*IntPtr.Size,name.Length);
            Marshal.Copy(name,0,IntPtr.Add(data,start),name.Length);
            Status io;
            int rc = NtSetInformationFile(file,out io,data,(uint)size,10);
            GC.KeepAlive(dir);
            if (rc == unchecked((int)0xc0000035)) throw new IOException("occupied");
            if (rc < 0) throw new IOException("rename failed");
        } finally { Marshal.FreeHGlobal(data); }
    }
    static void DeleteHandle(SafeFileHandle file) {
        // FILE_DISPOSITION_INFORMATION (infoClass = 13): single BOOLEAN byte = 1.
        IntPtr data = Marshal.AllocHGlobal(1);
        try {
            Marshal.WriteByte(data, 1);
            Status io;
            NtSetInformationFile(file, out io, data, 1u, 13);
        } finally { Marshal.FreeHGlobal(data); }
    }
    public static string Run(string op, string root, string rootId, string[] parts, string dirId,
        string temp, string tempId, string target, string b64, bool final, bool replace) {
        var dir = CreateFileW(root,DirAccess,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
        try {
            if (dir.IsInvalid || Id(dir,true) != rootId) throw new IOException("invalid");
            foreach (string part in parts) {
                var child = Child(dir,part,true,op == "pin" ? 3u : 1u,DirAccess,7u);
                dir.Dispose(); dir=child;
                Id(dir,true);
            }
            if (op == "pin") return Id(dir,true);
            if (Id(dir,true) != dirId) throw new IOException("invalid");
            if (op == "discard") {
                try {
                    using (var file = Child(dir,temp,false,1u,0x100080u | 0x10000u,7u)) {
                        if (Id(file,false) == tempId) DeleteHandle(file);
                    }
                } catch { }
                return "0:0";
            }
            using (var file = Child(dir,temp,false,tempId == "" ? 2u : 1u,0x100082u | (final ? 0x10000u : 0u),1u)) {
                string id = Id(file,false);
                if (tempId != "" && tempId != id) throw new IOException("invalid");
                using (var stream = new FileStream(file,FileAccess.Write)) {
                    var bytes = Convert.FromBase64String(b64);
                    stream.Seek(0,SeekOrigin.End); stream.Write(bytes,0,bytes.Length); stream.Flush();
                    if (final) {
                        try { Publish(file,dir,target,replace); }
                        catch { if (tempId == "") DeleteHandle(file); throw; }
                    }
                }
                return id;
            }
        } finally { dir.Dispose(); }
    }
}
'@
[Console]::InputEncoding = New-Object Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ($line -eq '') { continue }
    try {
        $r = $line | ConvertFrom-Json
        $out = [ArchiveAt]::Run([string]$r.op,[string]$r.root,[string]$r.rootId,[string[]]$r.parts,[string]$r.dirId,[string]$r.temp,[string]$r.tempId,[string]$r.target,[string]$r.b64,[bool]$r.final,[bool]$r.replace)
        [Console]::Out.WriteLine("OK:$out")
    } catch {
        if ($_.Exception.GetBaseException().Message -eq 'occupied') { [Console]::Out.WriteLine("ERR:12") }
        else { [Console]::Out.WriteLine("ERR:11") }
    }
    [Console]::Out.Flush()
}
`;

export type WindowsRoot = { root: string; rootId: string; parts: string[] };

export type WindowsChunkOp =
  | {
      op?: "write";
      dirId: string;
      temp: string;
      tempId: string;
      target: string;
      b64: string;
      final: boolean;
      replace: boolean;
    }
  | {
      op: "discard";
      dirId: string;
      temp: string;
      tempId: string;
    };

const WORKER_IDLE_MS = 30_000;
const REQUEST_TIMEOUT_MS = 30_000;

interface PendingRequest {
  resolve: (value: { dev: bigint; ino: bigint }) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  final?: boolean;
}

let worker: ChildProcessByStdio<Writable, Readable, null> | null = null;
let stdoutBuffer = "";
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let inflight: PendingRequest | null = null;
let queue: Promise<void> = Promise.resolve();

function stopWorker(): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  const child = worker;
  worker = null;
  stdoutBuffer = "";
  if (child) {
    try {
      child.stdin.end();
    } catch {}
    try {
      child.kill();
    } catch {}
  }
}

function scheduleIdleStop(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (!inflight) stopWorker();
  }, WORKER_IDLE_MS);
  idleTimer.unref?.();
}

function failInflight(error: Error): void {
  const current = inflight;
  if (!current) return;
  inflight = null;
  clearTimeout(current.timer);
  current.reject(error);
}

function ensureWorker(): ChildProcessByStdio<Writable, Readable, null> {
  if (worker && !worker.killed && worker.exitCode === null) {
    return worker;
  }
  stopWorker();
  const shell = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  const child = spawn(
    shell,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(SCRIPT, "utf16le").toString("base64"),
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );
  // Unref worker handles so an idle helper never blocks process shutdown.
  child.unref();
  (child.stdout as unknown as { unref?: () => void }).unref?.();
  (child.stdin as unknown as { unref?: () => void }).unref?.();

  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdoutBuffer += chunk;
    let newline = stdoutBuffer.indexOf("\n");
    while (newline !== -1) {
      const line = stdoutBuffer.slice(0, newline).replace(/\r$/, "").trim();
      stdoutBuffer = stdoutBuffer.slice(newline + 1);
      newline = stdoutBuffer.indexOf("\n");
      if (!line) continue;
      const current = inflight;
      if (!current) continue;
      inflight = null;
      clearTimeout(current.timer);
      if (process.env.LOG_LEVEL === "debug") {
        console.debug("history-export:windows-at", {
          final: current.final,
          line: line.startsWith("OK:") ? "OK" : line,
        });
      }
      const okMatch = /^OK:(\d+):(\d+)$/.exec(line);
      if (okMatch) {
        current.resolve({
          dev: BigInt(okMatch[1]!),
          ino: BigInt(okMatch[2]!),
        });
      } else if (line === "ERR:12") {
        current.reject(userError("srv_export_target_occupied"));
      } else {
        current.reject(userError("srv_export_file_invalid"));
      }
      scheduleIdleStop();
    }
  });

  child.stdin.on("error", () => {
    if (worker === child) stopWorker();
    failInflight(userError("srv_export_chunk_failed"));
  });
  child.on("error", () => {
    if (worker === child) stopWorker();
    failInflight(userError("srv_export_chunk_failed"));
  });
  child.on("close", () => {
    if (worker === child) stopWorker();
    failInflight(userError("srv_export_file_invalid"));
  });

  worker = child;
  return child;
}

export async function windowsAt(
  root: WindowsRoot,
  chunk?: WindowsChunkOp,
): Promise<{ dev: bigint; ino: bigint }> {
  const payload = chunk
    ? chunk.op === "discard"
      ? {
          op: "discard",
          ...root,
          dirId: chunk.dirId,
          temp: chunk.temp,
          tempId: chunk.tempId,
          target: "",
          b64: "",
          final: false,
          replace: false,
        }
      : {
          op: "write",
          ...root,
          dirId: chunk.dirId,
          temp: chunk.temp,
          tempId: chunk.tempId,
          target: chunk.target,
          b64: chunk.b64,
          final: chunk.final,
          replace: chunk.replace,
        }
    : {
        op: "pin",
        ...root,
        dirId: "",
        temp: "",
        tempId: "",
        target: "",
        b64: "",
        final: false,
        replace: false,
      };

  const run = async (): Promise<{ dev: bigint; ino: bigint }> => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    const child = ensureWorker();
    return await new Promise<{ dev: bigint; ino: bigint }>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (inflight?.timer === timer) {
          stopWorker();
          failInflight(userError("srv_export_chunk_failed"));
        }
      }, REQUEST_TIMEOUT_MS);
      timer.unref?.();
      inflight = {
        resolve,
        reject,
        timer,
        final: payload.final,
      };
      child.stdin.write(`${JSON.stringify(payload)}\n`, (err) => {
        if (err && inflight?.timer === timer) {
          stopWorker();
          failInflight(userError("srv_export_chunk_failed"));
        }
      });
    });
  };

  const resultPromise = queue.then(run, run);
  queue = resultPromise.then(
    () => undefined,
    () => undefined,
  );
  return await resultPromise;
}
