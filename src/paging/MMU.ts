// src/paging/MMU.ts
// Teaches: virtual vs physical addresses, page tables, TLB, segfaults, isolation

import { c, tag } from '../utils/colors';
import { banner, section, sleep, printTable } from '../utils/display';

const PAGE_SIZE = 64;  // 64-byte pages (small for demo clarity)
const NUM_FRAMES = 8;  // 8 physical frames
const VIRT_PAGES = 4;  // each process has 4 virtual pages

// ─── Types ────────────────────────────────────────────────────────────────────

interface PageTableEntry {
  valid: boolean;
  frame: number;  // physical frame number
  dirty: boolean; // was this page written to?
  accessed: boolean;
}

interface TLBEntry {
  vpn: number;    // virtual page number
  pfn: number;    // physical frame number
  pid: number;
}

interface Process {
  pid: number;
  name: string;
  pageTable: PageTableEntry[];
  color: string;
}

// ─── MMU class ────────────────────────────────────────────────────────────────

class MMU {
  private physicalMemory: (string | null)[] = new Array(NUM_FRAMES).fill(null);
  private tlb: TLBEntry[] = [];  // Translation Lookaside Buffer (cache)
  private tlbHits = 0;
  private tlbMisses = 0;
  private processes: Process[] = [];
  private nextFrame = 0;

  createProcess(pid: number, name: string, color: string): Process {
    const proc: Process = {
      pid, name, color,
      pageTable: Array.from({ length: VIRT_PAGES }, () => ({
        valid: false, frame: -1, dirty: false, accessed: false,
      })),
    };
    this.processes.push(proc);
    return proc;
  }

  // Map a virtual page to a physical frame for a process
  mapPage(proc: Process, vpn: number): void {
    if (this.nextFrame >= NUM_FRAMES) {
      console.log(tag.err('Out of physical frames! (page fault → need to evict a page)'));
      return;
    }
    const frame = this.nextFrame++;
    proc.pageTable[vpn] = { valid: true, frame, dirty: false, accessed: false };
    this.physicalMemory[frame] = `${proc.name}[v${vpn}]`;
    console.log(tag.mmu(`Mapped ${proc.name} vPage ${vpn} → physical frame ${frame}`));
  }

  // Translate virtual address → physical address
  translate(proc: Process, virtualAddr: number, isWrite = false): number | null {
    const vpn = Math.floor(virtualAddr / PAGE_SIZE);     // which page?
    const offset = virtualAddr % PAGE_SIZE;               // offset within page

    console.log(`\n  ${c.dim}→ Translating VA 0x${virtualAddr.toString(16).padStart(4, '0')} for ${proc.name}`);
    console.log(`     VPN=${vpn}, offset=${offset}${c.reset}`);

    // Step 1: Check TLB first (fast path)
    const tlbEntry = this.tlb.find(e => e.vpn === vpn && e.pid === proc.pid);
    if (tlbEntry) {
      this.tlbHits++;
      console.log(tag.ok(`TLB HIT! VPN ${vpn} → PFN ${tlbEntry.pfn} (cached, no page table walk needed)`));
      const physAddr = tlbEntry.pfn * PAGE_SIZE + offset;
      if (isWrite) proc.pageTable[vpn].dirty = true;
      return physAddr;
    }

    // TLB miss — walk the page table
    this.tlbMisses++;
    console.log(tag.warn('TLB MISS — walking page table...'));

    // Step 2: Check page table
    if (vpn >= proc.pageTable.length) {
      this.segfault(proc, virtualAddr, 'address beyond process space');
      return null;
    }

    const pte = proc.pageTable[vpn];
    if (!pte.valid) {
      this.segfault(proc, virtualAddr, `page ${vpn} not mapped`);
      return null;
    }

    // Load into TLB
    this.tlb.push({ vpn, pfn: pte.frame, pid: proc.pid });
    if (this.tlb.length > 4) this.tlb.shift(); // TLB has limited entries (LRU eviction)

    pte.accessed = true;
    if (isWrite) pte.dirty = true;

    const physAddr = pte.frame * PAGE_SIZE + offset;
    console.log(tag.ok(`Page table walk: VPN ${vpn} → frame ${pte.frame} → PA 0x${physAddr.toString(16).padStart(4, '0')}`));
    return physAddr;
  }

  segfault(proc: Process, addr: number, reason: string): void {
    console.log(`\n  ${c.red}${c.bold}╔══════════════════════════════════════╗${c.reset}`);
    console.log(`  ${c.red}${c.bold}║  SEGMENTATION FAULT                  ║${c.reset}`);
    console.log(`  ${c.red}${c.bold}╠══════════════════════════════════════╣${c.reset}`);
    console.log(`  ${c.red}${c.bold}║${c.reset}  Process : ${proc.name.padEnd(26)}${c.red}${c.bold}║${c.reset}`);
    console.log(`  ${c.red}${c.bold}║${c.reset}  Address : 0x${addr.toString(16).padStart(4,'0').padEnd(22)}${c.red}${c.bold}║${c.reset}`);
    console.log(`  ${c.red}${c.bold}║${c.reset}  Reason  : ${reason.padEnd(26)}${c.red}${c.bold}║${c.reset}`);
    console.log(`  ${c.red}${c.bold}╚══════════════════════════════════════╝${c.reset}`);
    console.log(`  ${c.dim}OS sends SIGSEGV to the process. Process is killed.${c.reset}`);
  }

  printPhysicalMemory(): void {
    section('Physical Memory (frames)');
    const rows = this.physicalMemory.map((content, i) => [
      String(i),
      `0x${(i * PAGE_SIZE).toString(16).padStart(4, '0')}`,
      content ?? `${c.dim}(free)${c.reset}`,
    ]);
    printTable(['Frame', 'Physical Addr', 'Contents'], rows);
  }

  printPageTable(proc: Process): void {
    section(`Page Table — ${proc.name} (PID ${proc.pid})`);
    console.log(`  ${c.dim}This table lives in kernel memory. Only the OS can see it.${c.reset}\n`);
    const rows = proc.pageTable.map((e, vpn) => [
      String(vpn),
      `0x${(vpn * PAGE_SIZE).toString(16).padStart(4, '0')}`,
      e.valid ? `Frame ${e.frame}` : '—',
      e.valid ? `0x${(e.frame * PAGE_SIZE).toString(16).padStart(4, '0')}` : '—',
      e.dirty ? 'Y' : 'N',
      e.valid ? 'mapped' : `${c.red}unmapped${c.reset}`,
    ]);
    printTable(['VPN', 'Virtual Addr', 'Maps to', 'Physical Addr', 'Dirty', 'Status'], rows);
  }

  printTLBStats(): void {
    const total = this.tlbHits + this.tlbMisses;
    const rate = total > 0 ? ((this.tlbHits / total) * 100).toFixed(0) : '0';
    console.log(`\n  ${c.bold}TLB stats:${c.reset} ${c.green}${this.tlbHits} hits${c.reset} / ${c.red}${this.tlbMisses} misses${c.reset} (hit rate: ${rate}%)`);
    console.log(`  ${c.dim}Real CPUs achieve 95-99% TLB hit rate. A miss costs ~100 cycles.${c.reset}`);
  }
}

// ─── Module entry point ───────────────────────────────────────────────────────

export async function runPaging(): Promise<void> {
  banner('MODULE 4 — Virtual Memory & Paging');
  console.log(`${c.dim}  Every process thinks it owns the entire address space.`);
  console.log(`  The MMU (Memory Management Unit) translates virtual → physical on the fly.`);
  console.log(`  This gives processes isolation — one process can't read another's memory.${c.reset}\n`);

  await sleep(800);

  const mmu = new MMU();
  const proc1 = mmu.createProcess(1, 'browser',  c.cyan);
  const proc2 = mmu.createProcess(2, 'editor',   c.green);

  section('Setting up page tables');
  console.log(`${c.dim}  Browser gets 3 virtual pages, editor gets 2 pages.`);
  console.log(`  Both see address 0x0000 — but they map to DIFFERENT physical frames!${c.reset}\n`);

  mmu.mapPage(proc1, 0);  // browser page 0
  mmu.mapPage(proc1, 1);  // browser page 1
  mmu.mapPage(proc1, 2);  // browser page 2
  mmu.mapPage(proc2, 0);  // editor page 0 — same VPN but different frame!
  mmu.mapPage(proc2, 1);  // editor page 1

  mmu.printPhysicalMemory();
  mmu.printPageTable(proc1);
  mmu.printPageTable(proc2);

  await sleep(500);
  section('Translating virtual addresses');

  console.log(`\n  ${c.cyan}${c.bold}browser${c.reset} reads virtual address 0x0010 (page 0, offset 16):`);
  mmu.translate(proc1, 0x0010);

  console.log(`\n  ${c.green}${c.bold}editor${c.reset}  reads virtual address 0x0010 (page 0, offset 16):`);
  mmu.translate(proc2, 0x0010);

  console.log(`\n  ${c.dim}↑ Same virtual address, different physical frames. That's isolation!${c.reset}`);

  await sleep(500);
  section('TLB in action (cache for translations)');
  console.log(`${c.dim}  The TLB caches recent translations so we don't walk the page table every time.${c.reset}\n`);

  mmu.translate(proc1, 0x0020);  // miss — loads into TLB
  mmu.translate(proc1, 0x0025);  // hit! — same page, different offset
  mmu.translate(proc1, 0x0030);  // hit!
  mmu.printTLBStats();

  await sleep(500);
  section('Segmentation fault demo');
  console.log(`${c.dim}  What happens when a process accesses memory it doesn't own?${c.reset}\n`);

  mmu.translate(proc2, 0x0100); // page 4 — not mapped for editor!
  mmu.translate(proc1, 0x0300); // way out of range

  console.log(`\n${c.cyan}  Key insight: without paging, one buggy program could corrupt all others.`);
  console.log(`  Virtual memory is the foundation of process isolation in every modern OS.${c.reset}\n`);
}
