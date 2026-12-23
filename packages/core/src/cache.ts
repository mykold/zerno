import type { LocalKeyhive } from "@automerge/automerge-repo-keyhive";

/** What keyhive answered, until it changes */
export class KeyhiveCache<T> {
  private readonly answers = new Map<string, Promise<T>>();

  constructor(local: LocalKeyhive) {
    local.onChange(() => this.answers.clear());
  }

  get(key: string, ask: () => Promise<T>): Promise<T> {
    let answer = this.answers.get(key);
    if (!answer) {
      answer = ask();
      this.answers.set(key, answer);
      answer.catch(() => this.answers.delete(key));
    }
    return answer;
  }
}
