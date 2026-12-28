// Every model writes a little differently. What you see should not.

// Some write their thoughts into the answer, between tags. Takes the pieces as
// they arrive, a tag may be cut anywhere, and says which is which.
const OPEN = /^\s*<(think|thinking|thought|reasoning)>/i;
const CLOSE = /<\/(?:think|thinking|thought|reasoning)>\s*/i;
const LONGEST = 14; // characters a tag can have

const splitter = emit => {
  let rest = '';
  let mode = 'start'; // then 'thinking' or 'text'
  const say = (type, text) => text && emit({ type, text });
  const step = last => {
    if (mode == 'start') {
      const open = OPEN.exec(rest);
      if (open) {
        rest = rest.slice(open[0].length);
        mode = 'thinking';
      } else if (!last && /^\s*(<[a-z]{0,9})?$/i.test(rest)) return;
      else mode = 'text';
    }
    const close = CLOSE.exec(rest);
    if (mode == 'thinking') {
      if (close) {
        say('thinking', rest.slice(0, close.index));
        rest = rest.slice(close.index + close[0].length);
        mode = 'text';
      } else {
        const keep = last ? 0 : LONGEST;
        say('thinking', rest.slice(0, Math.max(0, rest.length - keep)));
        rest = rest.slice(Math.max(0, rest.length - keep));
        return;
      }
    } else if (close && !closed && rest[close.index - 1] != '`') {
      // Some leave the first tag out. Then all of it was a thought.
      say('text', rest.slice(0, close.index));
      emit({ type: 'rethink', text: '' });
      rest = rest.slice(close.index + close[0].length);
    }
    if (mode == 'text' && close) closed = true;
    // Only the end of a piece can hold half a tag.
    const half = last || closed ? null : /<\/?[a-z]{0,9}$/i.exec(rest);
    const until = half ? half.index : rest.length;
    say('text', rest.slice(0, until));
    rest = rest.slice(until);
  };
  let closed = false;
  return {
    add(text) {
      rest += text;
      step(false);
    },
    end: () => step(true)
  };
};

// Marks that belong to the model and not to the answer.
const MARKS =
  /(?:<\|(?:im_end|im_start|eot_id|end|endoftext|end_of_text|eom_id|assistant|return)\|>|<\/s>|<end_of_turn>)\s*/g;

const line = text =>
  text
    .replace(
      /^(\s*)(?:[-*+•]|\d+[.)])\s+\[( ?|x|X)\]\s+/,
      (all, space, on) => `${space}- [${on.trim() ? 'x' : ' '}] `
    )
    .replace(/^(\s*)(?:[-*+•]\s+)?[☐□]\s*/, '$1- [ ] ')
    .replace(/^(\s*)(?:[-*+•]\s+)?[☑☒]\s*/, '$1- [x] ')
    .replace(/^(\s*)•\s+/, '$1- ');

const tidy = text => {
  let out = text.trim();
  // The whole answer as one block of Markdown source.
  const whole = /^```(?:markdown|md)\s*\n([\s\S]*?)\n?```$/i.exec(out);
  if (whole && !/^```/m.test(whole[1])) out = whole[1];
  let fence = '';
  return out
    .split('\n')
    .map(l => {
      const mark = /^\s*(```+|~~~+)/.exec(l);
      if (mark && (!fence || (mark[1][0] == fence[0] && mark[1].length >= fence.length)))
        fence = fence ? '' : mark[1];
      return mark || fence ? l : line(l.replace(MARKS, ''));
    })
    .join('\n')
    .trim();
};

module.exports = { splitter, tidy };
