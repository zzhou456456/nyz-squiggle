// Every round the chooser sees one prompt from each depth, so a light option is always there.
// Prompts are written so that answers can match: the group's task is to write the same thing.
export const DEPTHS = ['light', 'medium', 'deeper']

export const PROMPTS = {
  light: [
    'A snack for a 3am study session',
    'The best place on campus to take a nap',
    'An app everyone has on their phone',
    'Something you always find in a dorm fridge',
    'A breakfast food',
    'A song everyone knows the words to',
    'A word that describes Atlanta weather',
    'The most-used emoji',
    'A pizza topping',
    'Something you lose all the time',
    'A fast food place',
    'A board game or card game',
  ],
  medium: [
    'The best way to spend a free Saturday',
    'Something to bring to a deserted island',
    'A skill you wish you learned as a kid',
    'A hobby that looks fun but you have never tried',
    'A city you would love to visit',
    'The hardest part of the first week somewhere new',
    'A movie you could rewatch forever',
    'A class everyone should take once',
    'Something that makes a meeting feel too long',
    'A job you would want if school did not matter',
  ],
  deeper: [
    'Something that makes a new place feel like home',
    'What makes someone easy to talk to',
    'A small thing that makes your day better',
    'Something you miss from where you grew up',
    'What you look for in a club or group',
    'Something that helps when you feel nervous',
    'A food that reminds you of family',
    'The best part of meeting new people',
  ],
}

// Deterministic per group+round so every phone in the group sees the same three options.
// Stepping by round means a group never sees the same option twice within one list's length.
export function promptOptions(groupId, round) {
  let seed = 0
  for (const ch of groupId) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0
  return DEPTHS.map((depth) => {
    const list = PROMPTS[depth]
    return { depth, text: list[(seed + round) % list.length] }
  })
}
