# FakeOS 🖥️

> Learn OS concepts by building them — in TypeScript.

A fully interactive CLI simulator that teaches you how operating systems work from the inside out. No emulators, no hardware — just TypeScript, Node.js, and your terminal.

---

## Modules

| # | Module | OS Concepts You'll Learn |
|---|--------|--------------------------|
| 1 | **Shell** | `fork()`, `exec()`, pipes, file descriptors, builtins vs externals |
| 2 | **Process Scheduler** | FCFS, Round Robin, Priority, MLFQ, context switching, starvation |
| 3 | **Memory Allocator** | Bump allocator, free-list, buddy allocator, fragmentation, `malloc`/`free` |
| 4 | **Virtual Memory** | Page tables, TLB, MMU address translation, segfaults, process isolation |
| 5 | **Synchronization** | Race conditions, mutex, semaphore, deadlock, producer/consumer |
| 6 | **Filesystem** | Inodes, data blocks, directories, permissions, block reclaim |
| 7 | **IPC** | Pipes, signals, message queues, inter-process communication |

---

## Setup

```bash
# 1. Install dependencies (only TypeScript tooling — no runtime deps)
npm install

# 2. Run
npm start
```

Requires: **Node.js 18+**

---

## Project Structure

```
src/
├── index.ts              ← Interactive CLI menu
├── utils/
│   ├── colors.ts         ← ANSI color helpers
│   └── display.ts        ← Tables, banners, progress bars
├── shell/
│   └── Shell.ts          ← Real shell with fork/exec/pipes
├── scheduler/
│   └── Scheduler.ts      ← FCFS, RR, Priority, MLFQ with live animation
├── allocator/
│   └── Allocator.ts      ← Bump, Free-list, Buddy allocators
├── paging/
│   └── MMU.ts            ← Virtual memory + TLB simulation
├── sync/
│   └── Sync.ts           ← Race conditions, mutex, semaphore, deadlock
├── filesystem/
│   └── FileSystem.ts     ← Inode-based filesystem from scratch
└── ipc/
    └── IPC.ts            ← Pipes, signals, message queues
```

---

## What makes this different

Each module doesn't just *show* you the concept — it **demonstrates what goes wrong** without it:

- The scheduler shows the convoy effect before introducing preemption
- The allocator shows fragmentation before showing coalescing
- The sync module shows the race condition *first*, then the mutex fix
- The paging module triggers a real segfault and explains exactly why

---

## Next steps to go deeper

- **Shell**: Add job control (`&`, `fg`, `bg`), I/O redirection (`>`, `>>`, `<`)
- **Scheduler**: Implement CFS (Completely Fair Scheduler) — what Linux actually uses
- **Allocator**: Add `realloc()`, implement slab allocator (used for kernel objects)
- **Paging**: Add page replacement algorithms (LRU, Clock, OPT)
- **Filesystem**: Add journaling, hard links, symbolic links
- **IPC**: Add Unix domain sockets, shared memory with `mmap`

---

## Learning resources

- [OSDev Wiki](https://wiki.osdev.org) — the reference for OS internals
- [Operating Systems: Three Easy Pieces](https://ostep.org) — free textbook, excellent
- [Linux kernel source](https://github.com/torvalds/linux) — the real thing
- [Blog OS](https://os.phil-opp.com) — build a real kernel in Rust
