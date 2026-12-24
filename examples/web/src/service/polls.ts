/** The question is the text of its message. It never changes once sent */
export interface ZernoPoll {
  options: string[]
  multiple?: boolean
}

/** What an account chose, kept in its own message list like a reaction */
export interface ZernoVote {
  options: number[] /* Indexes in ZernoPoll.options, empty when taken back */
  at: number
}

/** An account votes from any of its devices, and its last vote counts */
export function lastVote(
  a: ZernoVote | undefined,
  b: ZernoVote | undefined
): ZernoVote | undefined {
  if (!a) return b
  if (!b) return a
  return b.at > a.at ? b : a
}

/** What counts of a vote: any client can write more than one option */
export function chosenOptions(poll: ZernoPoll, vote?: ZernoVote): number[] {
  if (!vote) return []
  if (poll.multiple) return vote.options
  return vote.options.slice(0, 1)
}

/** The options of `vote` after `option` was pressed */
export function toggleOption(
  poll: ZernoPoll,
  vote: ZernoVote | undefined,
  option: number
): number[] {
  const chosen = chosenOptions(poll, vote)
  if (chosen.includes(option)) return chosen.filter((o) => o !== option)
  if (poll.multiple) return [...chosen, option]
  return [option]
}
