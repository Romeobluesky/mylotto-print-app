import { readFile, writeFile } from 'node:fs/promises';

export interface ParseResult {
  combinations: number[][];
  invalidLineCount: number;
}

export async function parseLottoFile(filePath: string): Promise<ParseResult> {
  const buf = await readFile(filePath);
  const text = decodeBuffer(buf);
  return parseLottoText(text);
}

/** 한 줄에 조합 하나, 번호는 공백 없이 쉼표로 구분 (parseLottoFile 로 다시 열 수 있는 형식) */
export function formatLottoText(combinations: number[][]): string {
  return combinations.map((nums) => nums.join(',')).join('\r\n');
}

/** overwrite 가 false 면 같은 이름의 파일이 있을 때 실패한다 */
export async function saveLottoFile(filePath: string, combinations: number[][], overwrite: boolean): Promise<void> {
  await writeFile(filePath, formatLottoText(combinations), { encoding: 'utf8', flag: overwrite ? 'w' : 'wx' });
}

export function parseLottoText(text: string): ParseResult {
  const lines = text.split(/\r?\n/);
  const combinations: number[][] = [];
  let invalidLineCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0) continue;

    // 콤마·공백·탭 어느 것으로 구분해도 허용 (섞여 있어도 됨)
    const tokens = line.split(/[,\s]+/).filter((t) => t.length > 0);
    if (tokens.length === 0) continue;

    if (tokens.length > 6) {
      invalidLineCount++;
      continue;
    }

    const nums: number[] = [];
    let valid = true;
    for (const t of tokens) {
      if (!/^\d+$/.test(t)) {
        valid = false;
        break;
      }
      const n = Number(t);
      if (!Number.isInteger(n) || n < 1 || n > 45) {
        valid = false;
        break;
      }
      if (nums.includes(n)) {
        valid = false;
        break;
      }
      nums.push(n);
    }

    if (!valid) {
      invalidLineCount++;
      continue;
    }

    combinations.push(nums);
  }

  return { combinations, invalidLineCount };
}

function decodeBuffer(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.slice(3).toString('utf8');
  }
  return buf.toString('utf8');
}
