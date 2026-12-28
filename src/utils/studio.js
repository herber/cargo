'use strict';
// The portable part of Cargo Studio. Providers create the work; this module
// gives them a small, documented format Cargo can safely present and export.

const TYPES = {
  image: {
    label: 'image',
    prompt:
      'Create the requested image with your image-generation capability when it is available. In your answer, include the final image as standard Markdown using a direct https image URL: ![short description](https://...). Do not claim an image was created if you cannot provide a usable URL.'
  },
  landing: {
    label: 'landing page',
    prompt:
      'Create the requested landing page. Return a concise explanation followed by one complete, responsive, standalone HTML document in an ```html fenced block. Put CSS in a <style> element. Do not use JavaScript, inline event handlers, remote scripts, forms, or iframes: Cargo previews this output in a locked-down sandbox. Use only public https image URLs when an image is essential.'
  },
  deck: {
    label: 'presentation',
    prompt:
      'Create the requested pitch deck or presentation. Return a concise summary, then exactly one ```cargo-slides fenced JSON block. Use this schema: {"title":"Deck title","subtitle":"Optional subtitle","theme":{"background":"0F172A","foreground":"F8FAFC","accent":"38BDF8"},"slides":[{"title":"Slide title","body":["Short supporting point","Another point"],"notes":"Optional presenter note"}]}. Include a dedicated cover as the first slide. Use 3 to 12 slides, clear direct wording, one idea per slide, and no invented facts. Cargo will render and export this editable deck.'
  }
};

const intent = text => {
  const words = String(text || '').toLowerCase();
  const making = /\b(generate|create|make|design|build|draft)\b/.test(words);
  if (making && /\b(landing\s*page|website|web\s*page)\b/.test(words)) return 'landing';
  if (making && /\b(pitch\s*deck|powerpoint|pptx?|presentation|slide\s*deck|slides)\b/.test(words))
    return 'deck';
  if (making && /\b(image|illustration|poster|logo|artwork)\b/.test(words)) return 'image';
  return null;
};

const fenced = (text, language) => {
  const match = new RegExp('```' + language + '\\s*\\n([\\s\\S]*?)\\n?```', 'i').exec(String(text || ''));
  return match ? match[1].trim() : null;
};

const plain = (value, limit) =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
const color = (value, fallback) =>
  /^[0-9a-f]{6}$/i.test(String(value || '')) ? value.toUpperCase() : fallback;

const deck = text => {
  const source = fenced(text, 'cargo-slides');
  if (!source) return null;
  try {
    const found = JSON.parse(source);
    if (!found || typeof found != 'object' || !Array.isArray(found.slides)) return null;
    const slides = found.slides
      .slice(0, 20)
      .map(slide => ({
        title: plain(slide && slide.title, 120),
        body: Array.isArray(slide && slide.body)
          ? slide.body
              .map(point => plain(point, 260))
              .filter(Boolean)
              .slice(0, 10)
          : [],
        notes: plain(slide && slide.notes, 2000)
      }))
      .filter(slide => slide.title || slide.body.length);
    if (!slides.length) return null;
    return {
      title: plain(found.title, 120) || 'Untitled presentation',
      subtitle: plain(found.subtitle, 180),
      theme: {
        background: color(found.theme && found.theme.background, '0F172A'),
        foreground: color(found.theme && found.theme.foreground, 'F8FAFC'),
        accent: color(found.theme && found.theme.accent, '38BDF8')
      },
      slides
    };
  } catch (err) {
    return null;
  }
};

const landing = text => fenced(text, 'html');

module.exports = { TYPES, intent, deck, landing };
