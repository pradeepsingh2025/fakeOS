// src/scheduler/Scheduler.ts
// Teaches: CPU scheduling, preemption, starvation, turnaround time, context switching

import { c, tag } from '../utils/colors';
import { banner, section, sleep, progressBar, printTable } from '../utils/display';

// ─── Process model ────────────────────────────────────────────────────────────

export interface PCB {            // Process Control Block (what OS stores per process)
  pid: number;
  name: string;
  burstTime: number;             // total CPU time needed
  remaining: number;             // CPU time still needed
  priority: number;              // lower = higher priority
  arrivalTime: number;
  startTime: number;
  finishTime: number;
  waitingTime: number;
  turnaroundTime: number;
  state: 'ready' | 'running' | 'done';
  mlqLevel: number;              // for MLFQ: which queue level
}

function makePCB(pid: number, name: string, burst: number, priority = 3, arrival = 0): PCB {
  return {
    pid, name, burstTime: burst, remaining: burst,
    priority, arrivalTime: arrival,
    startTime: -1, finishTime: -1,
    waitingTime: 0, turnaroundTime: 0,
    state: 'ready', mlqLevel: 0,
  };
}

const DEMO_PROCESSES = (): PCB[] => [
  makePCB(1, 'editor',   5, 2, 0),
  makePCB(2, 'compiler', 8, 4, 0),
  makePCB(3, 'browser',  3, 1, 0),
  makePCB(4, 'music',    6, 3, 0),
  makePCB(5, 'backup',  10, 5, 0),
];

// ─── Visualisation helpers ────────────────────────────────────────────────────

function printProcessState(procs: PCB[], clock: number): void {
  process.stdout.write('\r');
  let line = `${c.dim}t=${String(clock).padStart(2)}${c.reset}  `;
  for (const p of procs) {
    if (p.state === 'done') {
      line += `${c.dim}[✓ ${p.name.substring(0, 6).padEnd(6)}]${c.reset} `;
    } else if (p.state === 'running') {
      line += `${c.green}${c.bold}[▶ ${p.name.substring(0, 6).padEnd(6)}]${c.reset} `;
    } else {
      line += `${c.yellow}[· ${p.name.substring(0, 6).padEnd(6)}]${c.reset} `;
    }
  }
  process.stdout.write(line);
}

function printStats(procs: PCB[]): void {
  const rows = procs.map(p => [
    String(p.pid),
    p.name,
    String(p.burstTime),
    String(p.waitingTime),
    String(p.turnaroundTime),
  ]);
  const avgWait = (procs.reduce((s, p) => s + p.waitingTime, 0) / procs.length).toFixed(1);
  const avgTA   = (procs.reduce((s, p) => s + p.turnaroundTime, 0) / procs.length).toFixed(1);
  console.log('\n');
  printTable(['PID', 'Process', 'Burst', 'Wait', 'Turnaround'], rows);
  console.log(`\n  ${c.bold}Avg wait: ${c.cyan}${avgWait}${c.reset}  |  Avg turnaround: ${c.cyan}${avgTA}${c.reset}\n`);
}

// ─── Algorithm 1: FCFS ────────────────────────────────────────────────────────

async function runFCFS(procs: PCB[]): Promise<void> {
  section('First Come First Served (FCFS)');
  console.log(`${c.dim}  Simplest scheduler. Runs each process to completion before the next.`);
  console.log(`  Problem: long processes block short ones — the "convoy effect".${c.reset}\n`);

  let clock = 0;
  for (const p of procs) {
    p.state = 'running';
    p.startTime = clock;

    for (let t = 0; t < p.burstTime; t++) {
      printProcessState(procs, clock);
      await sleep(120);
      clock++;
      p.remaining--;
      // All OTHER processes accumulate waiting time
      for (const other of procs) {
        if (other.state === 'ready') other.waitingTime++;
      }
    }

    p.state = 'done';
    p.finishTime = clock;
    p.turnaroundTime = p.finishTime - p.arrivalTime;
  }

  printStats(procs);
  console.log(`${c.yellow}  Notice: process-5 (backup, burst=10) blocks everything behind it.${c.reset}`);
  console.log(`${c.yellow}  That's the convoy effect — FCFS doesn't preempt long jobs.${c.reset}\n`);
}

// ─── Algorithm 2: Round Robin ─────────────────────────────────────────────────

async function runRoundRobin(procs: PCB[], quantum = 2): Promise<void> {
  section(`Round Robin (quantum = ${quantum} units)`);
  console.log(`${c.dim}  Each process gets a fixed time slice (quantum), then is preempted.`);
  console.log(`  Key insight: preemption = fair sharing. Context switches have a cost!${c.reset}\n`);

  const queue = [...procs];
  let clock = 0;
  let contextSwitches = 0;
  let prevPid = -1;

  while (queue.some(p => p.remaining > 0)) {
    const p = queue.find(q => q.remaining > 0 && q.state !== 'done');
    if (!p) break;

    if (p.pid !== prevPid) {
      contextSwitches++;
      if (prevPid !== -1) {
        console.log(`\n  ${c.dim}→ context switch (saved CPU state of PID ${prevPid}, loaded PID ${p.pid})${c.reset}`);
      }
    }
    prevPid = p.pid;
    p.state = 'running';
    if (p.startTime === -1) p.startTime = clock;

    const runFor = Math.min(quantum, p.remaining);
    for (let t = 0; t < runFor; t++) {
      printProcessState(procs, clock);
      await sleep(100);
      clock++;
      p.remaining--;
      for (const other of procs) {
        if (other.state === 'ready' && other.pid !== p.pid) other.waitingTime++;
      }
    }

    if (p.remaining === 0) {
      p.state = 'done';
      p.finishTime = clock;
      p.turnaroundTime = p.finishTime - p.arrivalTime;
    } else {
      p.state = 'ready';
      // Re-add to back of queue (circular)
      queue.push(p);
    }
  }

  printStats(procs);
  console.log(`  ${c.cyan}Total context switches: ${contextSwitches}${c.reset}`);
  console.log(`${c.yellow}  Smaller quantum → fairer but MORE context switches (overhead!)${c.reset}\n`);
}

// ─── Algorithm 3: Priority Scheduling ────────────────────────────────────────

async function runPriority(procs: PCB[]): Promise<void> {
  section('Priority Scheduling (preemptive)');
  console.log(`${c.dim}  Always run the highest-priority (lowest number) ready process.`);
  console.log(`  Problem: low-priority jobs may NEVER run — starvation!`);
  console.log(`  Fix: "aging" — gradually raise priority of waiting processes.${c.reset}\n`);

  let clock = 0;
  const AGING_INTERVAL = 4; // every N ticks, boost waiting processes

  while (procs.some(p => p.remaining > 0)) {
    // Pick highest priority ready process
    const ready = procs.filter(p => p.remaining > 0 && p.state !== 'done');
    if (!ready.length) break;

    // Aging: boost priority of long-waiting processes
    if (clock > 0 && clock % AGING_INTERVAL === 0) {
      for (const p of ready) {
        if (p.waitingTime > 0 && p.priority > 1) {
          p.priority = Math.max(1, p.priority - 1);
          console.log(`\n  ${c.yellow}[AGING] PID ${p.pid} (${p.name}) priority boosted to ${p.priority}${c.reset}`);
        }
      }
    }

    ready.sort((a, b) => a.priority - b.priority);
    const current = ready[0];
    current.state = 'running';
    if (current.startTime === -1) current.startTime = clock;

    printProcessState(procs, clock);
    await sleep(110);
    clock++;
    current.remaining--;

    for (const p of procs) {
      if (p.pid !== current.pid && p.remaining > 0 && p.state !== 'done') {
        p.waitingTime++;
        p.state = 'ready';
      }
    }

    if (current.remaining === 0) {
      current.state = 'done';
      current.finishTime = clock;
      current.turnaroundTime = current.finishTime - current.arrivalTime;
    }
  }

  printStats(procs);
}

// ─── Algorithm 4: MLFQ (how Linux/Windows actually work) ─────────────────────

async function runMLFQ(procs: PCB[]): Promise<void> {
  section('Multi-Level Feedback Queue (MLFQ)');
  console.log(`${c.dim}  The algorithm used in Linux, macOS, and Windows.`);
  console.log(`  Queues: Q0 (quantum=1, highest priority) → Q1 (q=2) → Q2 (q=4, lowest)`);
  console.log(`  Rule: use full quantum → demote to slower queue (you're CPU-bound)`);
  console.log(`  Rule: yield early → stay in fast queue (you're I/O-bound, like a shell)${c.reset}\n`);

  const LEVELS = [
    { quantum: 1, color: c.green },
    { quantum: 2, color: c.yellow },
    { quantum: 4, color: c.red },
  ];
  const queues: PCB[][] = [[], [], []];
  for (const p of procs) queues[0].push(p);

  let clock = 0;

  while (procs.some(p => p.remaining > 0)) {
    let current: PCB | null = null;
    let level = 0;

    for (let l = 0; l < queues.length; l++) {
      const next = queues[l].find(p => p.remaining > 0);
      if (next) { current = next; level = l; break; }
    }

    if (!current) break;

    const { quantum, color } = LEVELS[level];
    current.state = 'running';
    if (current.startTime === -1) current.startTime = clock;

    process.stdout.write(`\n  ${color}Q${level}${c.reset} `);

    let usedFull = true;
    for (let t = 0; t < quantum; t++) {
      if (current.remaining === 0) { usedFull = false; break; }
      printProcessState(procs, clock);
      await sleep(100);
      clock++;
      current.remaining--;
      for (const p of procs) {
        if (p.pid !== current.pid && p.remaining > 0 && p.state !== 'done') p.waitingTime++;
      }
    }

    if (current.remaining === 0) {
      current.state = 'done';
      current.finishTime = clock;
      current.turnaroundTime = current.finishTime - current.arrivalTime;
    } else {
      current.state = 'ready';
      queues[level] = queues[level].filter(p => p.pid !== current!.pid);

      if (usedFull) {
        // Used full quantum — CPU-bound, demote
        const nextLevel = Math.min(level + 1, queues.length - 1);
        current.mlqLevel = nextLevel;
        queues[nextLevel].push(current);
        console.log(`\n  ${c.dim}→ PID ${current.pid} used full quantum → demoted to Q${nextLevel}${c.reset}`);
      } else {
        queues[level].push(current);
      }
    }
  }

  printStats(procs);
  console.log(`${c.cyan}  This is essentially how your OS right now decides who gets the CPU.${c.reset}\n`);
}

// ─── Module entry point ───────────────────────────────────────────────────────

export async function runScheduler(): Promise<void> {
  banner('MODULE 2 — Process Scheduler');
  console.log(`${c.dim}  5 demo processes, each needing different amounts of CPU time.`);
  console.log(`  Watch how different algorithms affect fairness, wait time, and throughput.${c.reset}\n`);

  const algorithms = [
    { name: 'FCFS',         fn: async () => runFCFS(DEMO_PROCESSES()) },
    { name: 'Round Robin',  fn: async () => runRoundRobin(DEMO_PROCESSES(), 2) },
    { name: 'Priority',     fn: async () => runPriority(DEMO_PROCESSES()) },
    { name: 'MLFQ',         fn: async () => runMLFQ(DEMO_PROCESSES()) },
  ];

  const readline = await import('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const ask = (q: string): Promise<string> =>
    new Promise(res => rl.question(q, res));

  for (let i = 0; i < algorithms.length; i++) {
    const alg = algorithms[i];
    const ans = await ask(`\n  ${c.cyan}Run "${alg.name}"? (y/n/q to quit)${c.reset} `);
    if (ans.toLowerCase() === 'q') break;
    if (ans.toLowerCase() !== 'y') continue;
    await alg.fn();
  }

  rl.close();
}
