// src/index.ts — FakeOS Interactive CLI
// The main menu that ties all modules together

import * as readline from 'readline';
import { c } from './utils/colors';
import { banner, section } from './utils/display';
import { runShell } from './shell/Shell';
import { runScheduler } from './scheduler/Scheduler';
import { runAllocator } from './allocator/Allocator';
import { runPaging } from './paging/MMU';
import { runSync } from './sync/Sync';
import { runFilesystem } from './filesystem/FileSystem';
import { runIPC } from './ipc/IPC';

// ─── Module registry ───────────────────────────────────────────────────────────

interface Module {
  key: string;
  name: string;
  concepts: string;
  run: () => Promise<void>;
}

const MODULES: Module[] = [
  {
    key: '1',
    name: 'Shell',
    concepts: 'fork(), exec(), pipes, file descriptors, builtins',
    run: runShell,
  },
  {
    key: '2',
    name: 'Process Scheduler',
    concepts: 'FCFS, Round Robin, Priority, MLFQ, context switching',
    run: runScheduler,
  },
  {
    key: '3',
    name: 'Memory Allocator',
    concepts: 'Bump, Free-list, Buddy allocator, fragmentation, malloc/free',
    run: runAllocator,
  },
  {
    key: '4',
    name: 'Virtual Memory',
    concepts: 'Page tables, TLB, MMU translation, segfaults, isolation',
    run: runPaging,
  },
  {
    key: '5',
    name: 'Synchronization',
    concepts: 'Race conditions, mutex, semaphore, deadlock, producer/consumer',
    run: runSync,
  },
  {
    key: '6',
    name: 'Filesystem',
    concepts: 'Inodes, data blocks, directories, allocate/free, permissions',
    run: runFilesystem,
  },
  {
    key: '7',
    name: 'IPC',
    concepts: 'Pipes, signals, message queues, inter-process communication',
    run: runIPC,
  },
];

// ─── Main menu ─────────────────────────────────────────────────────────────────

function printMenu(): void {
  console.clear();
  const title = 'FakeOS — Learn OS concepts by building them';
  const width = 58;
  const line  = '═'.repeat(width);
  console.log(`\n${c.cyan}${c.bold}╔${line}╗${c.reset}`);
  console.log(`${c.cyan}${c.bold}║${c.reset}${c.bold}${title.padStart(Math.floor((width + title.length) / 2)).padEnd(width)}${c.reset}${c.cyan}${c.bold}║${c.reset}`);
  console.log(`${c.cyan}${c.bold}╚${line}╝${c.reset}\n`);

  for (const mod of MODULES) {
    const key = `${c.cyan}${c.bold}[${mod.key}]${c.reset}`;
    const name = `${c.bold}${mod.name.padEnd(22)}${c.reset}`;
    const concepts = `${c.dim}${mod.concepts}${c.reset}`;
    console.log(`  ${key} ${name} ${concepts}`);
  }

  console.log(`\n  ${c.cyan}${c.bold}[q]${c.reset} Quit`);
  console.log(`\n${c.dim}  Written in TypeScript + Node.js — no external dependencies${c.reset}\n`);
}

// ─── Entry point ──────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const ask = (q: string): Promise<string> =>
    new Promise(res => rl.question(q, res));

  while (true) {
    printMenu();
    const choice = (await ask(`  ${c.cyan}${c.bold}→${c.reset} Choose a module: `)).trim().toLowerCase();

    if (choice === 'q' || choice === 'quit') {
      console.log(`\n  ${c.cyan}Goodbye! Keep building.${c.reset}\n`);
      rl.close();
      break;
    }

    const mod = MODULES.find(m => m.key === choice);
    if (!mod) {
      console.log(`\n  ${c.red}Unknown option. Press Enter to try again.${c.reset}`);
      await ask('');
      continue;
    }

    rl.close();  // close so module can use readline
    try {
      await mod.run();
    } catch (err) {
      console.log(`\n  ${c.red}Module error: ${err}${c.reset}`);
    }

    // Re-open readline for menu
    const rl2 = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise<void>(res => rl2.question(`\n  ${c.dim}Press Enter to return to menu...${c.reset}`, () => { rl2.close(); res(); }));

    // Restart main loop with fresh readline
    return main();
  }
}

main().catch(console.error);
