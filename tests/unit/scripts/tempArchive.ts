import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/** Points ARCHIVE_DIR at a fresh temp folder; returns it and a cleanup function. */
export function useTempArchive() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tldr-archive-"));
  const previous = process.env.ARCHIVE_DIR;
  process.env.ARCHIVE_DIR = dir;
  return {
    dir,
    read: (rel: string) => JSON.parse(fs.readFileSync(path.join(dir, rel), "utf8")),
    exists: (rel: string) => fs.existsSync(path.join(dir, rel)),
    write: (rel: string, data: unknown) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), JSON.stringify(data));
    },
    cleanup: () => {
      if (previous === undefined) delete process.env.ARCHIVE_DIR;
      else process.env.ARCHIVE_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
