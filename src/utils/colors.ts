// src/utils/colors.ts
// Pure ANSI escape codes — no external dependencies

export const c = {
  reset:   '\x1b[0m',
  bold:    '\x1b[1m',
  dim:     '\x1b[2m',

  black:   '\x1b[30m',
  red:     '\x1b[31m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  blue:    '\x1b[34m',
  magenta: '\x1b[35m',
  cyan:    '\x1b[36m',
  white:   '\x1b[37m',

  bgRed:     '\x1b[41m',
  bgGreen:   '\x1b[42m',
  bgYellow:  '\x1b[43m',
  bgBlue:    '\x1b[44m',
  bgMagenta: '\x1b[45m',
  bgCyan:    '\x1b[46m',
};

export const tag = {
  info:    (s: string) => `${c.cyan}${c.bold}[INFO]${c.reset}  ${s}`,
  ok:      (s: string) => `${c.green}${c.bold}[ OK ]${c.reset}  ${s}`,
  warn:    (s: string) => `${c.yellow}${c.bold}[WARN]${c.reset}  ${s}`,
  err:     (s: string) => `${c.red}${c.bold}[ERR ]${c.reset}  ${s}`,
  sched:   (s: string) => `${c.magenta}${c.bold}[SCHED]${c.reset} ${s}`,
  mem:     (s: string) => `${c.blue}${c.bold}[MEM ]${c.reset}  ${s}`,
  mmu:     (s: string) => `${c.cyan}${c.bold}[MMU ]${c.reset}  ${s}`,
  fs:      (s: string) => `${c.green}${c.bold}[ FS ]${c.reset}  ${s}`,
  sync:    (s: string) => `${c.yellow}${c.bold}[SYNC]${c.reset}  ${s}`,
  ipc:     (s: string) => `${c.magenta}${c.bold}[IPC ]${c.reset}  ${s}`,
};
