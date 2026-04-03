// src/filesystem/FileSystem.ts
// Teaches: inodes, data blocks, directories, FAT-style linking, journaling concept

import { c, tag } from '../utils/colors';
import { banner, section, printTable } from '../utils/display';

// ─── Types ────────────────────────────────────────────────────────────────────

const BLOCK_SIZE = 64;   // bytes per block
const NUM_BLOCKS = 32;   // total data blocks on disk
const NUM_INODES = 16;   // max files/dirs

interface Inode {
  id: number;
  name: string;
  isDir: boolean;
  size: number;
  blocks: number[];       // which data blocks hold this file's content
  createdAt: number;
  permissions: string;   // e.g. "rw-r--r--"
  parentId: number;       // parent directory inode
}

interface DataBlock {
  id: number;
  used: boolean;
  content: string;        // stored bytes (as string for display)
}

// ─── Filesystem ───────────────────────────────────────────────────────────────

class SimpleFS {
  private inodes: (Inode | null)[] = new Array(NUM_INODES).fill(null);
  private blocks: DataBlock[] = Array.from({ length: NUM_BLOCKS }, (_, i) => ({
    id: i, used: false, content: '',
  }));
  private nextInodeId = 0;

  constructor() {
    // Root directory is always inode 0
    this.inodes[0] = {
      id: 0, name: '/', isDir: true, size: 0,
      blocks: [], createdAt: Date.now(),
      permissions: 'rwxr-xr-x', parentId: 0,
    };
    this.nextInodeId = 1;
  }

  private allocateInode(): number | null {
    for (let i = 0; i < NUM_INODES; i++) {
      if (!this.inodes[i]) return i;
    }
    return null;
  }

  private allocateBlocks(needed: number): number[] {
    const allocated: number[] = [];
    for (const block of this.blocks) {
      if (!block.used) {
        allocated.push(block.id);
        block.used = true;
        if (allocated.length === needed) break;
      }
    }
    return allocated;
  }

  private getInode(id: number): Inode | null {
    return this.inodes[id] ?? null;
  }

  private findByPath(path: string): Inode | null {
    if (path === '/') return this.inodes[0];
    const parts = path.replace(/^\//, '').split('/');
    let current = this.inodes[0]!;

    for (const part of parts) {
      const child = this.inodes.find(
        n => n && n.name === part && n.parentId === current.id
      );
      if (!child) return null;
      current = child;
    }
    return current;
  }

  mkdir(path: string): void {
    const parts = path.replace(/^\//, '').split('/');
    const name = parts[parts.length - 1];
    const parentPath = '/' + parts.slice(0, -1).join('/');
    const parent = this.findByPath(parentPath === '/' ? '/' : parentPath);

    if (!parent || !parent.isDir) {
      console.log(tag.err(`Parent directory not found: ${parentPath}`));
      return;
    }

    const inodeIdx = this.allocateInode();
    if (inodeIdx === null) { console.log(tag.err('No free inodes!')); return; }

    this.inodes[inodeIdx] = {
      id: inodeIdx, name, isDir: true, size: 0,
      blocks: [], createdAt: Date.now(),
      permissions: 'rwxr-xr-x', parentId: parent.id,
    };

    console.log(tag.fs(`mkdir ${path} → inode ${inodeIdx} allocated`));
  }

  write(path: string, content: string): void {
    const parts = path.replace(/^\//, '').split('/');
    const name = parts[parts.length - 1];
    const parentPath = parts.length === 1 ? '/' : '/' + parts.slice(0, -1).join('/');
    const parent = this.findByPath(parentPath);

    if (!parent || !parent.isDir) {
      console.log(tag.err(`Directory not found: ${parentPath}`));
      return;
    }

    // Does file already exist?
    let inode = this.inodes.find(n => n && n.name === name && n.parentId === parent.id && !n.isDir) ?? null;

    if (inode) {
      // Free old blocks
      for (const bid of inode.blocks) {
        this.blocks[bid].used = false;
        this.blocks[bid].content = '';
      }
      inode.blocks = [];
      console.log(tag.fs(`Overwriting ${path} — freed old blocks`));
    } else {
      const inodeIdx = this.allocateInode();
      if (inodeIdx === null) { console.log(tag.err('No free inodes!')); return; }
      this.inodes[inodeIdx] = {
        id: inodeIdx, name, isDir: false, size: 0,
        blocks: [], createdAt: Date.now(),
        permissions: 'rw-r--r--', parentId: parent.id,
      };
      inode = this.inodes[inodeIdx]!;
      console.log(tag.fs(`Creating ${path} → inode ${inodeIdx}`));
    }

    // Divide content into blocks
    const blocksNeeded = Math.ceil(content.length / BLOCK_SIZE);
    const allocatedBlocks = this.allocateBlocks(blocksNeeded);

    if (allocatedBlocks.length < blocksNeeded) {
      console.log(tag.err('Not enough free blocks on disk!'));
      return;
    }

    for (let i = 0; i < blocksNeeded; i++) {
      const chunk = content.substring(i * BLOCK_SIZE, (i + 1) * BLOCK_SIZE);
      this.blocks[allocatedBlocks[i]].content = chunk;
    }

    inode.blocks = allocatedBlocks;
    inode.size = content.length;

    console.log(tag.fs(`Wrote ${content.length}B across ${blocksNeeded} block(s): [${allocatedBlocks.join(', ')}]`));
  }

  read(path: string): string | null {
    const inode = this.findByPath(path);
    if (!inode) {
      console.log(tag.err(`File not found: ${path}`));
      return null;
    }
    if (inode.isDir) {
      console.log(tag.err(`${path} is a directory`));
      return null;
    }
    const content = inode.blocks.map(bid => this.blocks[bid].content).join('');
    console.log(tag.fs(`Reading ${path} → inode ${inode.id}, blocks [${inode.blocks.join(', ')}], ${inode.size}B`));
    return content;
  }

  ls(path = '/'): void {
    const dir = this.findByPath(path);
    if (!dir || !dir.isDir) { console.log(tag.err(`Not a directory: ${path}`)); return; }

    const children = this.inodes.filter(n => n && n.parentId === dir.id && n.id !== dir.id);
    if (children.length === 0) { console.log(`  ${c.dim}(empty directory)${c.reset}`); return; }

    const rows = children.map(n => [
      n!.permissions,
      String(n!.size),
      n!.isDir ? `${c.cyan}${n!.name}/${c.reset}` : n!.name,
      String(n!.id),
      n!.blocks.length > 0 ? `[${n!.blocks.join(', ')}]` : '—',
    ]);
    printTable(['Permissions', 'Size', 'Name', 'Inode', 'Blocks'], rows);
  }

  rm(path: string): void {
    const inode = this.findByPath(path);
    if (!inode) { console.log(tag.err(`Not found: ${path}`)); return; }
    if (inode.isDir) { console.log(tag.err('Use rmdir for directories')); return; }

    for (const bid of inode.blocks) {
      this.blocks[bid].used = false;
      this.blocks[bid].content = '';
    }

    console.log(tag.fs(`rm ${path} → freed inode ${inode.id}, blocks [${inode.blocks.join(', ')}]`));
    this.inodes[inode.id] = null;
  }

  printInodeTable(): void {
    section('Inode table (file metadata lives here, NOT in the file)');
    const used = this.inodes.filter(Boolean) as Inode[];
    const rows = used.map(n => [
      String(n.id),
      n.isDir ? `${c.cyan}DIR${c.reset}` : 'FILE',
      n.name,
      String(n.size) + 'B',
      n.blocks.length > 0 ? `[${n.blocks.join(',')}]` : '—',
      n.permissions,
    ]);
    printTable(['Inode', 'Type', 'Name', 'Size', 'Blocks', 'Perms'], rows);
  }

  printBlockMap(): void {
    section('Block allocation map');
    process.stdout.write('  ');
    for (let i = 0; i < NUM_BLOCKS; i++) {
      if (this.blocks[i].used) {
        process.stdout.write(`${c.green}█${c.reset}`);
      } else {
        process.stdout.write(`${c.dim}░${c.reset}`);
      }
    }
    const used  = this.blocks.filter(b => b.used).length;
    const free  = NUM_BLOCKS - used;
    process.stdout.write(`\n  ${c.green}${used} used${c.reset} / ${c.dim}${free} free${c.reset} (${NUM_BLOCKS} total × ${BLOCK_SIZE}B = ${NUM_BLOCKS * BLOCK_SIZE}B disk)\n\n`);
  }
}

// ─── Module entry ─────────────────────────────────────────────────────────────

export async function runFilesystem(): Promise<void> {
  banner('MODULE 6 — Filesystem');
  console.log(`${c.dim}  Building a filesystem from scratch — inodes, data blocks, directories.`);
  console.log(`  An inode is a data structure that describes a file: its size, permissions,`);
  console.log(`  and which blocks on disk hold its content. The filename is NOT in the inode!${c.reset}\n`);

  const fs = new SimpleFS();

  section('Creating directories and files');
  fs.mkdir('/home');
  fs.mkdir('/home/user');
  fs.mkdir('/etc');

  fs.write('/home/user/hello.txt', 'Hello from ToyOS filesystem! This is how your OS stores files.');
  fs.write('/etc/config.cfg', 'kernel=toyos\nversion=1.0\ndebug=true\nscheduler=mlfq\nmem_algo=buddy');
  fs.write('/home/user/code.ts', 'const x: number = 42;\nconsole.log("OS concepts are fun!");\n// More code here...\nfunction main() { return x * 2; }');

  fs.printInodeTable();
  fs.printBlockMap();

  section('Listing directories');
  console.log(`  ls /home/user:`);
  fs.ls('/home/user');
  console.log(`\n  ls /etc:`);
  fs.ls('/etc');

  section('Reading files');
  const content = fs.read('/home/user/hello.txt');
  if (content) {
    console.log(`\n  ${c.green}Content:${c.reset} "${content}"`);
  }

  section('Deleting a file and checking block reclaim');
  fs.printBlockMap();
  fs.rm('/etc/config.cfg');
  console.log(tag.fs('After deletion — those blocks are free for reuse:'));
  fs.printBlockMap();

  section('Overwriting a file');
  console.log(`${c.dim}  Writing new content to hello.txt — old blocks freed, new ones allocated${c.reset}\n`);
  fs.write('/home/user/hello.txt', 'Updated!');
  fs.printInodeTable();
  fs.printBlockMap();

  console.log(`${c.cyan}  Key insight: deleting a file just frees its inode + blocks.`);
  console.log(`  The data is still on disk until overwritten — that's why file recovery works!${c.reset}\n`);
}
