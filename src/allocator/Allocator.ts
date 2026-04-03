// src/allocator/Allocator.ts
// Teaches: heap, malloc/free, fragmentation, allocation strategies

import { c, tag } from '../utils/colors';
import { banner, section, sleep, memoryRow } from '../utils/display';

// ─── Memory block model ───────────────────────────────────────────────────────

interface Block {
  start: number;
  size: number;
  free: boolean;
  label: string;  // which allocation owns this
}

const PALETTE = [c.bgGreen, c.bgCyan, c.bgMagenta, c.bgYellow, c.bgRed, c.bgBlue];
let paletteIdx = 0;

function nextColor(): string {
  return PALETTE[paletteIdx++ % PALETTE.length];
}

// ─── Visual memory dump ───────────────────────────────────────────────────────

function visualize(memory: Block[], totalSize: number, title: string): void {
  const DISPLAY_WIDTH = 40;
  const bytesPerCell = totalSize / DISPLAY_WIDTH;

  process.stdout.write(`\n  ${c.bold}${title}${c.reset}\n  `);

  for (let cell = 0; cell < DISPLAY_WIDTH; cell++) {
    const addr = Math.floor(cell * bytesPerCell);
    const block = memory.find(b => b.start <= addr && addr < b.start + b.size);

    if (!block || block.free) {
      process.stdout.write(`${c.dim}░${c.reset}`);
    } else {
      const color = PALETTE[memory.filter(b => !b.free).indexOf(block) % PALETTE.length];
      process.stdout.write(`${color} ${c.reset}`);
    }
  }

  process.stdout.write('\n  ');
  process.stdout.write(`${c.dim}0x0000${' '.repeat(DISPLAY_WIDTH - 12)}0x${totalSize.toString(16).toUpperCase()}${c.reset}`);
  process.stdout.write('\n\n');

  // Block legend
  for (const b of memory) {
    if (!b.free) {
      const i = memory.filter(x => !x.free).indexOf(b);
      console.log(`  ${PALETTE[i % PALETTE.length]}  ${c.reset} ${b.label} — ${b.size}B at 0x${b.start.toString(16).padStart(4, '0')}`);
    }
  }

  // Fragmentation stat
  const freeBlocks = memory.filter(b => b.free);
  const totalFree  = freeBlocks.reduce((s, b) => s + b.size, 0);
  const fragmented = freeBlocks.length > 1
    ? ` ${c.yellow}(${freeBlocks.length} fragments — external fragmentation!)${c.reset}`
    : '';
  console.log(`\n  ${c.dim}Free: ${totalFree}/${totalSize} bytes${c.reset}${fragmented}`);
}

// ─── 1. Bump Allocator ────────────────────────────────────────────────────────

class BumpAllocator {
  private ptr = 0;
  private mem: Block[] = [];

  constructor(private size: number) {
    this.mem.push({ start: 0, size, free: true, label: 'free' });
  }

  malloc(bytes: number, label: string): number | null {
    if (this.ptr + bytes > this.size) return null;
    const addr = this.ptr;
    this.ptr += bytes;
    // Update memory view
    this.mem = [];
    if (addr > 0)
      this.mem.push({ start: 0, size: addr, free: false, label: 'allocated' });
    this.mem.push({ start: addr, size: bytes, free: false, label });
    if (this.ptr < this.size)
      this.mem.push({ start: this.ptr, size: this.size - this.ptr, free: true, label: 'free' });
    return addr;
  }

  free(_addr: number): void {
    // Bump allocator CANNOT free individual blocks — only reset everything
    console.log(tag.warn('Bump allocator ignores free() — it only knows how to move forward!'));
    console.log(`  ${c.dim}This is why bump allocators are only used in very specific scenarios.${c.reset}`);
  }

  getBlocks(): Block[] { return this.mem; }
  getSize(): number { return this.size; }
}

// ─── 2. Free-List Allocator (First Fit) ──────────────────────────────────────

class FreeListAllocator {
  private blocks: Block[];
  private allocs: Map<number, Block> = new Map();
  private colorMap: Map<number, string> = new Map();

  constructor(private size: number) {
    this.blocks = [{ start: 0, size, free: true, label: 'free' }];
  }

  malloc(bytes: number, label: string): number | null {
    // First fit: find first free block big enough
    const idx = this.blocks.findIndex(b => b.free && b.size >= bytes);
    if (idx === -1) return null;

    const block = this.blocks[idx];
    const addr = block.start;

    if (block.size > bytes) {
      // Split the block
      const remainder: Block = { start: addr + bytes, size: block.size - bytes, free: true, label: 'free' };
      this.blocks.splice(idx, 1,
        { start: addr, size: bytes, free: false, label },
        remainder
      );
    } else {
      this.blocks[idx] = { start: addr, size: bytes, free: false, label };
    }

    this.allocs.set(addr, this.blocks.find(b => b.start === addr)!);
    this.colorMap.set(addr, nextColor());
    return addr;
  }

  free(addr: number): void {
    const idx = this.blocks.findIndex(b => b.start === addr && !b.free);
    if (idx === -1) {
      console.log(tag.err(`No allocation found at address 0x${addr.toString(16)}`));
      return;
    }

    this.blocks[idx].free = true;
    this.blocks[idx].label = 'free';

    // Coalesce adjacent free blocks (prevents fragmentation)
    let coalesced = false;
    for (let i = 0; i < this.blocks.length - 1; i++) {
      if (this.blocks[i].free && this.blocks[i + 1].free) {
        this.blocks[i].size += this.blocks[i + 1].size;
        this.blocks.splice(i + 1, 1);
        i--;
        coalesced = true;
      }
    }
    if (coalesced) {
      console.log(tag.ok('Adjacent free blocks coalesced — reduced fragmentation'));
    }
  }

  getBlocks(): Block[] { return this.blocks; }
  getSize(): number { return this.size; }
}

// ─── 3. Buddy Allocator ───────────────────────────────────────────────────────

class BuddyAllocator {
  private blocks: Block[];
  constructor(private size: number) {
    this.blocks = [{ start: 0, size, free: true, label: 'free' }];
  }

  private nextPow2(n: number): number {
    let p = 1;
    while (p < n) p *= 2;
    return p;
  }

  malloc(bytes: number, label: string): number | null {
    const needed = this.nextPow2(bytes); // round up to power of 2
    console.log(tag.info(`Buddy: request ${bytes}B → rounded up to ${needed}B (next power of 2)`));

    let best: { idx: number; block: Block } | null = null;
    for (let i = 0; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      if (b.free && b.size >= needed) {
        if (!best || b.size < best.block.size) best = { idx: i, block: b };
      }
    }
    if (!best) return null;

    // Split until we reach the right size
    while (best.block.size > needed) {
      const half = best.block.size / 2;
      const buddy: Block = { start: best.block.start + half, size: half, free: true, label: 'free' };
      this.blocks.splice(best.idx, 1,
        { start: best.block.start, size: half, free: true, label: 'free' },
        buddy,
      );
      best = { idx: best.idx, block: this.blocks[best.idx] };
      console.log(tag.info(`  Split block → two buddies of ${half}B each`));
    }

    this.blocks[best.idx] = { ...best.block, free: false, label };
    return best.block.start;
  }

  free(addr: number): void {
    const idx = this.blocks.findIndex(b => b.start === addr && !b.free);
    if (idx === -1) return;
    this.blocks[idx].free = true;
    this.blocks[idx].label = 'free';

    // Merge with buddy if both free
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < this.blocks.length - 1; i++) {
        const a = this.blocks[i], b = this.blocks[i + 1];
        if (a.free && b.free && a.size === b.size && a.start + a.size === b.start) {
          this.blocks.splice(i, 2, { start: a.start, size: a.size * 2, free: true, label: 'free' });
          console.log(tag.ok(`Buddy merge! Two ${a.size}B blocks → one ${a.size * 2}B block`));
          merged = true;
          break;
        }
      }
    }
  }

  getBlocks(): Block[] { return this.blocks; }
  getSize(): number { return this.size; }
}

// ─── Module entry point ───────────────────────────────────────────────────────

export async function runAllocator(): Promise<void> {
  banner('MODULE 3 — Memory Allocator');
  console.log(`${c.dim}  You are implementing malloc() and free() from scratch.`);
  console.log(`  Each allocator uses a different strategy to manage a 256-byte heap.${c.reset}\n`);

  const { createInterface } = await import('readline');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string): Promise<string> => new Promise(res => rl.question(q, res));

  // ── Bump Allocator demo ──
  section('1. Bump Allocator — simplest possible');
  console.log(`${c.dim}  Move a pointer forward on every malloc(). Never free.${c.reset}\n`);

  const bump = new BumpAllocator(256);
  const a1 = bump.malloc(64, 'kernel');
  console.log(tag.mem(`malloc(64) → 0x${(a1 ?? 0).toString(16).padStart(4, '0')}`));
  const a2 = bump.malloc(32, 'heap');
  console.log(tag.mem(`malloc(32) → 0x${(a2 ?? 0).toString(16).padStart(4, '0')}`));
  const a3 = bump.malloc(96, 'stack');
  console.log(tag.mem(`malloc(96) → 0x${(a3 ?? 0).toString(16).padStart(4, '0')}`));
  visualize(bump.getBlocks(), bump.getSize(), 'Memory after 3 allocations:');
  bump.free(0);
  await ask(`\n  ${c.cyan}Press Enter to see the Free-List Allocator...${c.reset}`);

  // ── Free List demo ──
  section('2. Free-List Allocator (First Fit) — supports free()');
  console.log(`${c.dim}  Tracks free blocks in a list. On malloc(), finds first block big enough.`);
  console.log(`  On free(), returns block and coalesces adjacent free blocks.${c.reset}\n`);

  const fl = new FreeListAllocator(256);
  const f1 = fl.malloc(64, 'process-A');
  console.log(tag.mem(`malloc(64)  → 0x${(f1 ?? 0).toString(16).padStart(4, '0')}`));
  const f2 = fl.malloc(32, 'process-B');
  console.log(tag.mem(`malloc(32)  → 0x${(f2 ?? 0).toString(16).padStart(4, '0')}`));
  const f3 = fl.malloc(48, 'process-C');
  console.log(tag.mem(`malloc(48)  → 0x${(f3 ?? 0).toString(16).padStart(4, '0')}`));
  visualize(fl.getBlocks(), fl.getSize(), 'After 3 allocations:');

  console.log(tag.mem(`free(0x${(f2 ?? 0).toString(16).padStart(4, '0')}) — freeing process-B`));
  fl.free(f2 ?? 0);
  visualize(fl.getBlocks(), fl.getSize(), 'After freeing process-B (note the hole):');

  console.log(tag.mem('malloc(16) → will it reuse the freed hole?'));
  const f4 = fl.malloc(16, 'process-D');
  console.log(tag.ok(`Reused freed block → 0x${(f4 ?? 0).toString(16).padStart(4, '0')}`));
  visualize(fl.getBlocks(), fl.getSize(), 'After reuse + split:');
  await ask(`\n  ${c.cyan}Press Enter to see the Buddy Allocator...${c.reset}`);

  // ── Buddy Allocator demo ──
  section('3. Buddy Allocator — how Linux kernel allocates pages');
  console.log(`${c.dim}  Rounds requests up to powers of 2. Splits blocks in half recursively.`);
  console.log(`  On free, merges buddies back together. Very fast to coalesce.${c.reset}\n`);

  const buddy = new BuddyAllocator(256);
  const b1 = buddy.malloc(30, 'pgA'); // gets 32
  console.log(tag.mem(`malloc(30)  → 0x${(b1 ?? 0).toString(16).padStart(4, '0')} (rounded to 32)`));
  visualize(buddy.getBlocks(), buddy.getSize(), 'After alloc 30B:');

  const b2 = buddy.malloc(60, 'pgB'); // gets 64
  console.log(tag.mem(`malloc(60)  → 0x${(b2 ?? 0).toString(16).padStart(4, '0')} (rounded to 64)`));
  visualize(buddy.getBlocks(), buddy.getSize(), 'After alloc 60B:');

  console.log(tag.mem(`free(0x${(b1 ?? 0).toString(16).padStart(4, '0')}) → freeing pgA`));
  buddy.free(b1 ?? 0);
  console.log(tag.mem(`free(0x${(b2 ?? 0).toString(16).padStart(4, '0')}) → freeing pgB`));
  buddy.free(b2 ?? 0);
  visualize(buddy.getBlocks(), buddy.getSize(), 'After freeing both (buddies merged):');

  console.log(`\n${c.cyan}  Key insight: buddy allocator can restore large free blocks quickly`);
  console.log(`  because it always knows where each block's "buddy" is (XOR the bit!).${c.reset}\n`);

  rl.close();
}
