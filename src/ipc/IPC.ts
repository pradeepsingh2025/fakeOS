// src/ipc/IPC.ts
// Teaches: inter-process communication — pipes, signals, message queues

import { c, tag } from '../utils/colors';
import { banner, section, sleep } from '../utils/display';

// ─── Simulated Pipe ───────────────────────────────────────────────────────────

class Pipe {
  private buffer: string[] = [];
  private closed = false;
  private readers: Array<(data: string) => void> = [];

  write(data: string, from: string): void {
    if (this.closed) { console.log(tag.err('Broken pipe — reader already closed')); return; }
    console.log(tag.ipc(`${from} → pipe: "${data}"`));
    this.buffer.push(data);
    if (this.readers.length > 0) {
      const reader = this.readers.shift()!;
      reader(this.buffer.shift()!);
    }
  }

  async read(to: string): Promise<string> {
    if (this.buffer.length > 0) {
      const data = this.buffer.shift()!;
      console.log(tag.ipc(`pipe → ${to}: "${data}"`));
      return data;
    }
    return new Promise(resolve => {
      this.readers.push((data) => {
        console.log(tag.ipc(`pipe → ${to}: "${data}" (unblocked)`));
        resolve(data);
      });
    });
  }

  close(): void { this.closed = true; }
}

// ─── Simulated Signal system ──────────────────────────────────────────────────

type SignalHandler = (sig: string) => void;

class SignalBus {
  private handlers: Map<number, Map<string, SignalHandler>> = new Map();
  private processNames: Map<number, string> = new Map();

  register(pid: number, name: string): void {
    this.processNames.set(pid, name);
    this.handlers.set(pid, new Map());
    // Default handlers
    this.handle(pid, 'SIGINT',  () => console.log(tag.warn(`[PID ${pid}] ${name}: caught SIGINT (Ctrl+C) — default: terminate`)));
    this.handle(pid, 'SIGTERM', () => console.log(tag.warn(`[PID ${pid}] ${name}: caught SIGTERM — default: terminate`)));
    this.handle(pid, 'SIGKILL', () => console.log(tag.err(`[PID ${pid}] ${name}: SIGKILL — cannot be caught or ignored!`)));
    this.handle(pid, 'SIGUSR1', () => console.log(tag.info(`[PID ${pid}] ${name}: SIGUSR1 — user-defined signal`)));
  }

  handle(pid: number, signal: string, handler: SignalHandler): void {
    this.handlers.get(pid)?.set(signal, handler);
  }

  send(targetPid: number, signal: string, fromName = 'kernel'): void {
    const name = this.processNames.get(targetPid) ?? `PID-${targetPid}`;
    console.log(tag.ipc(`${fromName} → kill(${targetPid}, ${signal})`));
    const handler = this.handlers.get(targetPid)?.get(signal);
    if (handler) {
      handler(signal);
    } else {
      console.log(tag.warn(`[PID ${targetPid}] No handler for ${signal} — using default`));
    }
  }
}

// ─── Simulated Message Queue ──────────────────────────────────────────────────

interface Message {
  from: string;
  to: string;
  type: string;
  body: string;
  timestamp: number;
}

class MessageQueue {
  private queue: Message[] = [];
  private waiters: Map<string, Array<(msg: Message) => void>> = new Map();

  send(from: string, to: string, type: string, body: string): void {
    const msg: Message = { from, to, type, body, timestamp: Date.now() };
    console.log(tag.ipc(`msgq: ${from} → ${to} [${type}]: "${body}"`));

    const waiting = this.waiters.get(to);
    if (waiting && waiting.length > 0) {
      const resolve = waiting.shift()!;
      resolve(msg);
    } else {
      this.queue.push(msg);
    }
  }

  async receive(process: string): Promise<Message> {
    const waiting = this.queue.filter(m => m.to === process || m.to === '*');
    if (waiting.length > 0) {
      const msg = waiting[0];
      this.queue = this.queue.filter(m => m !== msg);
      return msg;
    }
    return new Promise(resolve => {
      if (!this.waiters.has(process)) this.waiters.set(process, []);
      this.waiters.get(process)!.push(resolve);
    });
  }
}

// ─── Module entry ─────────────────────────────────────────────────────────────

export async function runIPC(): Promise<void> {
  banner('MODULE 7 — Inter-Process Communication (IPC)');
  console.log(`${c.dim}  Processes are isolated — they can't share memory directly.`);
  console.log(`  The OS provides channels: pipes, signals, message queues, sockets.${c.reset}\n`);

  // ── Pipes ──
  section('1. Pipes — ls | grep | wc in real life');
  console.log(`${c.dim}  A pipe is a unidirectional byte stream between two processes.`);
  console.log(`  stdout of one process is connected to stdin of the next via a file descriptor.${c.reset}\n`);

  const pipe1 = new Pipe();
  const pipe2 = new Pipe();

  // Simulate: ls | grep .ts | count
  setTimeout(async () => {
    const files = ['main.ts', 'shell.ts', 'README.md', 'scheduler.ts', 'package.json'];
    for (const f of files) {
      pipe1.write(f, 'ls');
      await sleep(50);
    }
    pipe1.close();
  }, 10);

  const grepFilter = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      const line = await pipe1.read('grep(.ts)');
      if (line.endsWith('.ts')) pipe2.write(line, 'grep(.ts)');
    }
    pipe2.close();
  };

  const counter = async (): Promise<void> => {
    let count = 0;
    for (let i = 0; i < 3; i++) {
      try { await pipe2.read('wc'); count++; } catch { break; }
    }
    console.log(tag.ok(`wc result: ${count} .ts files found`));
  };

  await Promise.all([grepFilter(), counter()]);

  // ── Signals ──
  await sleep(200);
  section('2. Signals — async notifications between processes');
  console.log(`${c.dim}  Signals are software interrupts. The OS delivers them to a process`);
  console.log(`  asynchronously — the process drops what it's doing and runs the handler.${c.reset}\n`);

  const signals = new SignalBus();
  signals.register(100, 'web-server');
  signals.register(101, 'worker');

  // Install custom SIGTERM handler for web-server
  signals.handle(100, 'SIGTERM', (_sig) => {
    console.log(tag.ok('[PID 100] web-server: caught SIGTERM — graceful shutdown initiated...'));
    console.log(`  ${c.dim}(closing connections, flushing logs, then exiting cleanly)${c.reset}`);
  });

  signals.send(100, 'SIGUSR1', 'admin-tool');
  await sleep(100);
  signals.send(100, 'SIGTERM', 'systemd');
  await sleep(100);
  signals.send(101, 'SIGKILL', 'kernel');

  // ── Message queue ──
  await sleep(200);
  section('3. Message Queue — async request/response');
  console.log(`${c.dim}  Processes send structured messages to named queues.`);
  console.log(`  Receiver blocks until a message arrives — no busy-waiting.${c.reset}\n`);

  const mq = new MessageQueue();

  // Simulate microservice communication
  setTimeout(() => mq.send('api-gateway', 'auth-service', 'AUTH_CHECK',  '{ userId: 42, token: "abc123" }'), 50);
  setTimeout(() => mq.send('api-gateway', 'db-service',   'QUERY',       'SELECT * FROM users WHERE id=42'), 150);
  setTimeout(() => mq.send('auth-service','api-gateway',  'AUTH_RESULT', '{ valid: true, role: "admin" }'), 200);
  setTimeout(() => mq.send('db-service',  'api-gateway',  'QUERY_RESULT','{ id: 42, name: "Arun" }'), 300);

  const [authReply, dbReply] = await Promise.all([
    mq.receive('api-gateway'),
    mq.receive('api-gateway'),
  ]);

  console.log(tag.ok(`api-gateway assembled response:`));
  console.log(`  auth: ${authReply.body}`);
  console.log(`  data: ${dbReply.body}\n`);

  console.log(`${c.cyan}  Real OS IPC: pipes (anonymous/named), Unix sockets, shared memory,`);
  console.log(`  message queues (POSIX mqueue), signals, and D-Bus on Linux.${c.reset}\n`);
}
