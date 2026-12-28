'use strict';
// What went wrong, in plain words, and what to do about it.
const { providers } = require('../utils/providers');
const models = require('./models');

const VISION = 'https://ollama.com/search?c=vision';

const said = async answer => {
  try {
    const body = JSON.parse(await answer.text());
    const error = [].concat(body)[0].error;
    const deep = error && error.metadata && error.metadata.raw;
    return String(
      (typeof deep == 'string' && deep.length < 300 && deep) ||
        (error && error.message) ||
        (typeof error == 'string' ? error : '')
    ).slice(0, 500);
  } catch (err) {
    return ''; // not JSON
  }
};

const blind = async (where, model) => {
  const { name } = providers[where.provider];
  const other = await models.instead(where, model, m => m.sees);
  return {
    code: 'ability',
    message: `${model} cannot look at images.`,
    help: other.length
      ? `These ${name} models can:`
      : where.provider == 'ollama'
        ? 'None of the models on this computer can. Get one that does, for example with “ollama pull gemma3”, then choose it in Settings.'
        : `Choose a ${name} model that can, or remove the image and ask again.`,
    link: !other.length && where.provider == 'ollama' ? VISION : null,
    models: other
  };
};

const full = async (where, model) => {
  const all = await models.list(where).catch(() => []);
  const room = (all.find(m => m.id == model) || {}).room || 0;
  const other =
    where.provider == 'ollama' ? [] : await models.instead(where, model, m => room && m.room > room * 1.5);
  return {
    code: 'room',
    message: `This is more than ${model} can read at once.`,
    help: other.length
      ? 'Remove a page or a file, start a new chat, or use a model with more room:'
      : 'Remove a page or a file, or start a new chat.',
    models: other
  };
};

const gone = async (where, model) => {
  const { name } = providers[where.provider];
  const other = await models.instead({ ...where, fresh: true }, model, () => true);
  return {
    code: 'model',
    message:
      where.provider == 'ollama'
        ? `${model} is not on this computer.`
        : `${name} has no model called ${model}.`,
    help:
      (where.provider == 'ollama' ? `Get it with “ollama pull ${model}”` : 'Choose another in Settings') +
      (other.length ? ', or use one of these:' : '.'),
    models: other
  };
};

// `status` is 0 when the answer broke off after it had begun.
const explain = async ({ status, words, wait, where, model, images }) => {
  const { name, credits } = providers[where.provider];
  if (images && /image|vision|multi-?modal/i.test(words)) return blind(where, model);
  if (
    status == 413 ||
    /context.{0,12}(length|window|size)|too (long|large|many tokens)|maximum.{0,20}tokens/i.test(words)
  )
    return full(where, model);
  if (status == 401 || (status == 403 && /key|auth|permission/i.test(words)))
    return { code: 'auth', message: `${name} did not accept that API key.` };
  if (status == 402 || /insufficient.{0,12}(credit|quota|balance|funds)/i.test(words)) {
    const free = await models.instead(where, model, m => m.free);
    return {
      code: 'credits',
      message: `Your ${name} account has no credit left for this.`,
      help: free.length ? 'Add some, or use a model that costs nothing:' : 'Add some, then try again.',
      link: credits || null,
      models: free
    };
  }
  if (status == 404 || /model.{0,80}(not found|does not exist|not a valid)|not a valid model/i.test(words))
    return gone(where, model);
  if (status == 429)
    return {
      code: 'busy',
      message: `${name} gets too many requests right now.`,
      help: `Try again in ${wait > 0 ? `${wait} seconds` : 'a moment'}.${words ? ` It said: ${words}` : ''}`
    };
  if (status >= 500)
    return {
      code: 'api',
      message: `${name} has trouble right now (${status}).`,
      help: `Your message was fine. Try again in a moment, or use another model.${words ? ` It said: ${words}` : ''}`
    };
  return {
    code: 'api',
    message: words || (status ? `${name} answered with an error (${status}).` : 'The answer broke off.')
  };
};

const refused = async (answer, more) =>
  explain({
    status: answer.status,
    words: await said(answer),
    wait: Math.ceil(Number(answer.headers.get('retry-after'))) || 0,
    ...more
  });

module.exports = { explain, refused, blind };
