// src/sync/Sync.ts
// Teaches: race conditions, mutex, semaphore, deadlock, monitors

import { c, tag } from '../utils/colors';
import { banner, section, sleep, progressBar } from '../utils/display';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

// ─── Simulated Mutex ──────────────────────────────────────────────────────────

class Mutex {
  private locked = false;
  private queue: Array<() => void> = [];
  public owner: string | null = null;

  async lock(name: string): Promise<void> {
    if (!this.locked) {
      this.locked = true;
      this.owner = name;
      return;
    }
    // Must wait — add to queue
    return new Promise(resolve => this.queue.push(() => {
      this.owner = name;
      resolve();
    }));
  }

  unlock(name: string): void {
    if (this.owner !== name) {
      console.log(tag.err(`${name} tried to unlock a mutex it doesn't own!`));
      return;
    }
    if (this.queue.length > 0) {
      const next = this.queue.shift()!;
      next();  // wake up next waiter
    } else {
      this.locked = false;
      this.owner = null;
    }
  }

  isLocked(): boolean { return this.locked; }
}

// ─── Simulated Semaphore ──────────────────────────────────────────────────────

class Semaphore {
  private queue: Array<() => void> = [];

  constructor(private value: number) {}

  async wait(): Promise<void> {   // P() operation — "proberen" (try)
    if (this.value > 0) {
      this.value--;
      return;
    }
    return new Promise(resolve => this.queue.push(() => {
      resolve();
    }));
  }

  signal(): void {                // V() operation — "verhogen" (increment)
    if (this.queue.length > 0) {
      const next = this.queue.shift()!;
      next();
    } else {
      this.value++;
    }
  }

  getValue(): number { return this.value; }
}

// ─── Demo 1: Race condition (without mutex) ───────────────────────────────────

async function demoRaceCondition(): Promise<void> {
  section('Race Condition — what goes wrong without synchronization');
  console.log(`${c.dim}  Two "threads" both increment a shared counter 1000 times.`);
  console.log(`  Expected result: 2000. Actual result: ???${c.reset}\n`);

  let sharedCounter = 0;
  const ITERATIONS = 1000;

  // Simulate thread interleaving — the classic read-modify-write race
  async function unsafeIncrement(name: string): Promise<void> {
    for (let i = 0; i < ITERATIONS; i++) {
      // This is NOT atomic — 3 separate operations can be interleaved:
      // 1. READ  current value
      const current = sharedCounter;
      // 2. MODIFY (simulate context switch here — other thread can run!)
      await sleep(0);  // yield to event loop (simulates preemption)
      // 3. WRITE back
      sharedCounter = current + 1;
    }
    console.log(tag.info(`${name} finished`));
  }

  await Promise.all([
    unsafeIncrement('Thread-A'),
    unsafeIncrement('Thread-B'),
  ]);

  const lostUpdates = 2000 - sharedCounter;
  console.log(`\n  ${c.bold}Expected:${c.reset} ${c.green}2000${c.reset}`);
  console.log(`  ${c.bold}Got:     ${c.reset} ${c.red}${sharedCounter}${c.reset}`);
  console.log(`  ${c.red}${c.bold}Lost ${lostUpdates} updates — that's the race condition!${c.reset}`);
  console.log(`\n  ${c.dim}The read-modify-write of "counter++" is NOT atomic.`);
  console.log(`  Another thread can sneak in between the read and write.${c.reset}`);
}

// ─── Demo 2: Fix with Mutex ───────────────────────────────────────────────────

async function demoMutex(): Promise<void> {
  section('Mutex — fixing the race condition');
  console.log(`${c.dim}  A mutex (mutual exclusion lock) ensures only ONE thread runs`);
  console.log(`  the critical section at a time.${c.reset}\n`);

  let sharedCounter = 0;
  const mutex = new Mutex();
  const ITERATIONS = 20;

  async function safeIncrement(name: string): Promise<void> {
    for (let i = 0; i < ITERATIONS; i++) {
      // Acquire lock — if someone else holds it, we BLOCK here
      console.log(tag.sync(`${name} → lock()... ${mutex.isLocked() ? `${c.yellow}waiting (held by ${mutex.owner})${c.reset}` : `${c.green}acquired${c.reset}`}`));
      await mutex.lock(name);

      // CRITICAL SECTION — only one thread here at a time
      const current = sharedCounter;
      await sleep(10);  // simulate work / interleaving
      sharedCounter = current + 1;
      console.log(tag.sync(`${name} in critical section → counter = ${sharedCounter}`));

      // Release lock
      mutex.unlock(name);
      console.log(tag.sync(`${name} → unlock()`));

      await sleep(5);
    }
  }

  await Promise.all([
    safeIncrement('Thread-A'),
    safeIncrement('Thread-B'),
  ]);

  console.log(`\n  ${c.bold}Expected:${c.reset} ${c.green}${ITERATIONS * 2}${c.reset}`);
  console.log(`  ${c.bold}Got:     ${c.reset} ${sharedCounter === ITERATIONS * 2 ? c.green : c.red}${sharedCounter}${c.reset}`);
  if (sharedCounter === ITERATIONS * 2) console.log(`  ${c.green}${c.bold}✓ No race condition — mutex works!${c.reset}`);
}

// ─── Demo 3: Semaphore — Producer/Consumer ────────────────────────────────────

async function demoSemaphore(): Promise<void> {
  section('Semaphore — Producer/Consumer problem');
  console.log(`${c.dim}  Classic OS problem: a producer generates items, a consumer uses them.`);
  console.log(`  Semaphore counts how many items are ready. Consumer waits if empty.${c.reset}\n`);

  const BUFFER_SIZE = 3;
  const buffer: number[] = [];
  const empty  = new Semaphore(BUFFER_SIZE); // how many slots are free
  const filled = new Semaphore(0);            // how many items are ready
  const mutex  = new Mutex();

  let itemId = 0;
  const results: string[] = [];

  async function producer(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await sleep(80);
      await empty.wait();       // wait for a free slot
      await mutex.lock('prod');

      const item = ++itemId;
      buffer.push(item);
      const bar = progressBar(buffer.length, BUFFER_SIZE, 10, c.green);
      results.push(`${c.green}PRODUCE${c.reset} item-${item} | buffer ${bar} [${buffer.join(',')}]`);
      console.log(`  ${results[results.length - 1]}`);

      mutex.unlock('prod');
      filled.signal();          // signal that one more item is ready
    }
  }

  async function consumer(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await sleep(200);         // consumer is slower than producer
      await filled.wait();      // wait until something is ready
      await mutex.lock('cons');

      const item = buffer.shift()!;
      const bar = progressBar(buffer.length, BUFFER_SIZE, 10, c.cyan);
      results.push(`${c.cyan}CONSUME${c.reset} item-${item} | buffer ${bar} [${buffer.join(',') || 'empty'}]`);
      console.log(`  ${results[results.length - 1]}`);

      mutex.unlock('cons');
      empty.signal();           // signal that one slot is free
    }
  }

  await Promise.all([producer(), consumer()]);
  console.log(`\n  ${c.green}${c.bold}✓ No deadlock, no data corruption — semaphore + mutex worked!${c.reset}`);
}

// ─── Demo 4: Deadlock ─────────────────────────────────────────────────────────

async function demoDeadlock(): Promise<void> {
  section('Deadlock — when processes wait forever');
  console.log(`${c.dim}  Deadlock needs 4 conditions (Coffman conditions):`);
  console.log(`   1. Mutual exclusion   2. Hold & wait`);
  console.log(`   3. No preemption      4. Circular wait${c.reset}\n`);

  const lockA = new Mutex();
  const lockB = new Mutex();

  console.log(`  ${c.yellow}Setting up deadlock scenario:`);
  console.log(`  Thread-1 will acquire A then try to get B`);
  console.log(`  Thread-2 will acquire B then try to get A${c.reset}\n`);

  let deadlocked = false;

  const thread1 = async (): Promise<void> => {
    console.log(tag.sync('Thread-1 acquires Lock-A...'));
    await lockA.lock('Thread-1');
    console.log(tag.ok('Thread-1 holds Lock-A'));
    await sleep(100);
    console.log(tag.sync('Thread-1 tries to acquire Lock-B... (waiting)'));
    const timeout = setTimeout(() => {
      if (!deadlocked) {
        deadlocked = true;
        console.log(`\n  ${c.red}${c.bold}DEADLOCK DETECTED!${c.reset}`);
        console.log(`  ${c.dim}Thread-1 holds A, waiting for B`);
        console.log(`  Thread-2 holds B, waiting for A`);
        console.log(`  Neither can proceed. Both are stuck forever.${c.reset}`);
        console.log(`\n  ${c.cyan}Prevention strategies:`);
        console.log(`   • Lock ordering: always acquire locks in the same order`);
        console.log(`   • Timeout: give up if lock can't be acquired in N ms`);
        console.log(`   • Banker's algorithm: check if granting a resource leads to deadlock${c.reset}\n`);
      }
    }, 500);
    await lockB.lock('Thread-1');
    clearTimeout(timeout);
    lockB.unlock('Thread-1');
    lockA.unlock('Thread-1');
  };

  const thread2 = async (): Promise<void> => {
    console.log(tag.sync('Thread-2 acquires Lock-B...'));
    await lockB.lock('Thread-2');
    console.log(tag.ok('Thread-2 holds Lock-B'));
    await sleep(100);
    console.log(tag.sync('Thread-2 tries to acquire Lock-A... (waiting)'));
    await lockA.lock('Thread-2');
    lockA.unlock('Thread-2');
    lockB.unlock('Thread-2');
  };

  // Run both threads but don't await (they'll deadlock)
  thread1();
  thread2();
  await sleep(900);  // let the deadlock play out
}

// ─── Module entry ─────────────────────────────────────────────────────────────

export async function runSync(): Promise<void> {
  banner('MODULE 5 — Synchronization');

  await demoRaceCondition();
  await sleep(500);

  const { createInterface } = await import('readline');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string): Promise<string> => new Promise(res => rl.question(q, res));

  await ask(`\n  ${c.cyan}Press Enter to see the mutex fix...${c.reset}`);
  await demoMutex();

  await ask(`\n  ${c.cyan}Press Enter for semaphore / producer-consumer...${c.reset}`);
  await demoSemaphore();

  await ask(`\n  ${c.cyan}Press Enter for deadlock demo...${c.reset}`);
  await demoDeadlock();

  rl.close();
}
