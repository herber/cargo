'use strict';
// Check request features Cargo can verify before sending a prompt to a model.
const { providers } = require('../utils/providers');
const models = require('./models');
const { blind } = require('./trouble');

const parts = messages =>
  messages.flatMap(message => (Array.isArray(message.content) ? message.content : []));
const chars = messages =>
  messages.reduce((size, message) => {
    if (typeof message.content == 'string') return size + message.content.length;
    return (
      size +
      (message.content || []).reduce((n, block) => {
        if (typeof block.text == 'string') return n + block.text.length;
        if (block.source && block.source.type == 'text') return n + String(block.source.data || '').length;
        return n;
      }, 0)
    );
  }, 0);

const result = (status, detail, warnings = [], suggestions = []) => ({
  status,
  title: `Prompt support: ${status == 'supported' ? 'Supported' : status == 'limited' ? 'Limited' : status == 'unsupported' ? 'Unsupported' : 'Unverified'}`,
  detail,
  warnings,
  suggestions
});

module.exports = async ({
  provider,
  base,
  key,
  model,
  messages,
  search,
  research,
  researchKey,
  researchProvider,
  studio
}) => {
  const about = providers[provider];
  const selected = provider == 'claude' ? model || 'claude-opus-5-6' : model;
  const promptParts = parts(messages);
  const images = promptParts.some(part => part.type == 'image' || part.type == 'image_url');
  const pdf = promptParts.some(
    part => (part.source && part.source.media_type == 'application/pdf') || part.type == 'file'
  );
  const where = { provider, base, key };
  let catalog = [];
  if (provider != 'claude' && selected) catalog = await models.list(where).catch(() => []);
  const info =
    provider == 'claude' ? { id: selected, sees: true } : catalog.find(item => item.id == selected);
  const warnings = [];
  const suggestions = [];

  if (!selected)
    return {
      compatibility: result('unknown', 'Select a model in Settings to check this prompt.'),
      error: {
        code: 'setup',
        message: `Choose a ${about.name} model before sending this prompt.`,
        help: 'Open Settings and select a model.'
      }
    };

  if (pdf && provider != 'claude' && !about.pdf) {
    const compatibility = result(
      'unsupported',
      `${about.name} is not configured to accept PDF attachments.`,
      ['This prompt includes a PDF the selected provider cannot read.'],
      ['Remove the PDF, attach its text, or switch to Claude, OpenAI, or OpenRouter.']
    );
    return {
      compatibility,
      error: {
        code: 'ability',
        message: `${about.name} cannot read this PDF attachment.`,
        help: compatibility.suggestions[0]
      }
    };
  }

  if (images && info && info.sees === false) {
    const compatibility = result(
      'unsupported',
      `${selected} is text only and cannot read the image in this prompt.`,
      ['The image was not sent to the provider.'],
      ['Choose one of the image-capable models below, or remove the image.']
    );
    return { compatibility, error: await blind(where, selected) };
  }

  if (research && !researchKey) {
    warnings.push(
      'Shared web research needs a saved OpenAI or FreeLLMAPI key. This prompt will be answered without live web results.'
    );
    suggestions.push('Save an OpenAI or FreeLLMAPI API key in Chat settings, or turn off shared research.');
  }
  if (studio) {
    const artifact = require('../utils/studio').TYPES[studio];
    if (artifact && studio == 'image') {
      warnings.push(
        `Cargo can request a ${artifact.label}, but ${about.name} does not publish a portable capability flag for native artifact generation.`
      );
      suggestions.push(
        'Use a model with the provider’s image, code, or presentation generation feature enabled. Cargo will preview or export the artifact only when the provider returns the documented format.'
      );
    }
  }
  if (images && (!info || info.sees === undefined)) {
    warnings.push(`${about.name} has not reported whether ${selected} can read images.`);
    suggestions.push(
      'Remove the image or choose a model marked “Reads images” in Settings if the provider rejects it.'
    );
  }
  if (provider != 'claude' && catalog.length && !info) {
    warnings.push(
      `${selected} is not in ${about.name}’s model list, so Cargo cannot confirm its capabilities.`
    );
    suggestions.push(
      'Check the model name in Settings; the provider will make the final compatibility check.'
    );
  }

  const room = info && info.room;
  if (room) {
    const estimate = Math.ceil((chars(messages) + 1800) / 4);
    if (estimate > room * 0.85) {
      warnings.push(
        `The prompt is about ${estimate.toLocaleString()} tokens, near or above ${selected}’s ${room.toLocaleString()} token context window.`
      );
      suggestions.push(
        'Remove pages or files, start a new chat, or choose a model with a larger context window.'
      );
    }
  }

  const status = warnings.length ? 'limited' : info ? 'supported' : 'unknown';
  const detail =
    status == 'supported'
      ? `Cargo confirmed ${selected} supports the request format and detected features.${research && researchKey ? ` Cargo will use ${researchProvider == 'freellmapi' ? 'FreeLLMAPI’s local web search' : 'OpenAI’s gpt-6.3-astra'} for read-only web research, then send its sources to this model.` : ''}${studio && studio != 'image' ? ' Cargo can turn this model’s structured text into the requested preview or export.' : ''} This check does not guarantee answer quality.`
      : status == 'unknown'
        ? `Cargo could not verify ${selected}’s capabilities before sending. The provider will confirm whether it accepts the prompt.`
        : 'Cargo found limitations that may affect this prompt.';
  return { compatibility: result(status, detail, warnings, suggestions) };
};
