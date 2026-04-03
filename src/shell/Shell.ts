// src/shell/Shell.ts
// Teaches: fork(), exec(), pipes, file descriptors, syscalls

import * as readline from 'readline';
import { spawn, execSync } from 'child_process';
import * as path from 'path';
import * as os from 'os';
import { c, tag } from '../utils/colors';
import { banner, section } from '../utils/display';

interface HistoryEntry {
  cmd: string;
  pid: number;
  exitCode: number;
  duration: number;
}

const builtins: Record<string, (args: string[], history?: HistoryEntry[]) => void> = {
  cd: (args) => {
    // cd is a BUILTIN — cannot be a child process (child can't change parent's cwd)
    const target = args[0] ?? os.homedir();
    try {
      process.chdir(target);
      console.log(tag.ok(`Changed directory to ${process.cwd()}`));
    } catch {
      console.log(tag.err(`No such directory: ${target}`));
    }
  },
  pwd: () => {
    console.log(`  ${c.cyan}${process.cwd()}${c.reset}`);
  },
  clear: () => {
    process.stdout.write('\x1bc');
  },
  history: (_args, history: HistoryEntry[] = []) => {
    section('Command history (with exit codes + duration)');
    history.forEach((h, i) => {
      const status = h.exitCode === 0
        ? `${c.green}✓${c.reset}`
        : `${c.red}✗ (${h.exitCode})${c.reset}`;
      console.log(`  ${c.dim}${String(i + 1).padStart(3)}.${c.reset} ${status} ${h.cmd.padEnd(24)} ${c.dim}pid=${h.pid} (${h.duration}ms)${c.reset}`);
    });
  },
  help: () => {
    section('FakeOS Shell — concepts at play');
    const items = [
      ['fork()', 'Every external command forks a child process'],
      ['exec()',  'Child replaces itself with the new program'],
      ['pipe()',  'cmd1 | cmd2 connects stdout → stdin via a pipe fd'],
      ['wait()',  'Shell waits for child to exit (or runs it in bg with &)'],
      ['builtin', 'cd/pwd/history run IN the shell process — no fork'],
    ];
    for (const [concept, desc] of items) {
      console.log(`  ${c.cyan}${c.bold}${concept.padEnd(12)}${c.reset} ${desc}`);
    }
    console.log(`\n  ${c.dim}Type any shell command (ls, echo, cat, grep...)${c.reset}`);
    console.log(`  ${c.dim}Type 'exit' to return to the main menu${c.reset}\n`);
  },
};

export async function runShell(): Promise<void> {
  banner('MODULE 1 — Shell');
  console.log(`${c.dim}  This is a real shell built from scratch in TypeScript.`);
  console.log(`  Every command you type spawns a real child process via fork()+exec().`);
  console.log(`  Pipes are real file descriptor connections between processes.${c.reset}\n`);

  const history: HistoryEntry[] = [];

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  // Show prompt
  const prompt = () => {
    const cwd = process.cwd().replace(os.homedir(), '~');
    rl.setPrompt(`${c.green}${c.bold}fakeos${c.reset}:${c.cyan}${cwd}${c.reset}$ `);
    rl.prompt();
  };

  prompt();

  await new Promise<void>((resolve) => {
    rl.on('line', async (line) => {
      const input = line.trim();
      if (!input) { prompt(); return; }
      if (input === 'exit') { rl.close(); resolve(); return; }

      // Explain what's about to happen
      console.log(tag.info(`Parsing: "${input}"`));

      // Check for pipe
      if (input.includes('|')) {
        await runPipeline(input, history);
        prompt();
        return;
      }

      const [cmd, ...args] = input.split(/\s+/);

      // Check for builtins first
      if (cmd in builtins) {
        console.log(tag.info(`"${cmd}" is a BUILTIN — runs inside the shell process (no fork)`));
          builtins[cmd](args, history);
        prompt();
        return;
      }

      // External command — fork + exec
      console.log(tag.info(`"${cmd}" is EXTERNAL → fork() creates child, exec() loads the program`));
      const start = Date.now();

      const child = spawn(cmd, args, {
        stdio: 'inherit', // child inherits our stdin/stdout/stderr (fd 0,1,2)
        shell: false,
      });

      console.log(tag.ok(`Child process spawned → PID ${child.pid}`));

      child.on('error', (err) => {
        console.log(tag.err(`exec() failed: ${err.message}`));
      });

      child.on('close', (code) => {
        const duration = Date.now() - start;
        const exitCode = code ?? -1;
        history.push({ cmd: input, pid: child.pid ?? 0, exitCode, duration });

        if (exitCode === 0) {
          console.log(tag.ok(`Child PID ${child.pid} exited (code=${exitCode}, ${duration}ms) — parent (shell) resumes`));
        } else {
          console.log(tag.warn(`Child PID ${child.pid} exited with code ${exitCode} (${duration}ms)`));
        }
        prompt();
      });
    });

    rl.on('close', resolve);
  });
}

async function runPipeline(input: string, history: HistoryEntry[]): Promise<void> {
  const parts = input.split('|').map(p => p.trim());
  console.log(tag.info(`Pipe detected — ${parts.length} processes connected via file descriptors`));
  console.log(tag.info(`Each process: stdout → pipe fd → next process stdin`));

  const start = Date.now();
  let prevStdout: NodeJS.ReadableStream | null = null;

  const children = parts.map((part, i) => {
    const [cmd, ...args] = part.split(/\s+/);
    const isLast = i === parts.length - 1;

    const child = spawn(cmd, args, {
      stdio: [
        prevStdout ? 'pipe' : 'inherit', // stdin
        isLast ? 'inherit' : 'pipe',      // stdout
        'inherit',                         // stderr
      ],
    });

    if (prevStdout && child.stdin) {
      (prevStdout as NodeJS.ReadableStream).pipe(child.stdin);
    }

    prevStdout = child.stdout;

    console.log(tag.ok(`  Stage ${i + 1}: "${cmd}" → PID ${child.pid}`));
    return child;
  });

  await Promise.all(children.map(c =>
    new Promise<void>(res => c.on('close', () => res()))
  ));

  history.push({ cmd: input, pid: 0, exitCode: 0, duration: Date.now() - start });
}
