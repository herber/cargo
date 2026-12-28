'use strict';
const PptxGenJS = require('pptxgenjs');
const studio = require('../utils/studio');

const fileName = name =>
  String(name || 'Presentation')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'Presentation';

const presentation = async value => {
  // Re-parse using the renderer's strict shape instead of trusting IPC input.
  const deck = studio.deck(`\`\`\`cargo-slides\n${JSON.stringify(value)}\n\`\`\``);
  if (!deck)
    throw new Error('That presentation is incomplete or invalid. Ask the provider to create it again.');

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Cargo Studio';
  pptx.subject = deck.title;
  pptx.title = deck.title;
  pptx.company = 'Cargo';
  pptx.lang = 'en-US';
  pptx.theme = {
    headFontFace: 'Arial',
    bodyFontFace: 'Arial',
    lang: 'en-US'
  };

  deck.slides.forEach((item, index) => {
    const slide = pptx.addSlide();
    slide.background = { color: deck.theme.background };
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.14,
      fill: { color: deck.theme.accent },
      line: { color: deck.theme.accent, transparency: 100 }
    });
    if (!index) {
      slide.addText(deck.title, {
        x: 0.85,
        y: 1.55,
        w: 11.4,
        h: 1.25,
        fontFace: 'Arial',
        fontSize: 34,
        bold: true,
        color: deck.theme.foreground,
        margin: 0,
        breakLine: false,
        fit: 'shrink'
      });
      const subtitle = item.body[0] || deck.subtitle;
      if (subtitle)
        slide.addText(subtitle, {
          x: 0.88,
          y: 3.02,
          w: 8.9,
          h: 0.65,
          fontFace: 'Arial',
          fontSize: 18,
          color: deck.theme.foreground,
          transparency: 20,
          margin: 0,
          fit: 'shrink'
        });
      slide.addText('Created with Cargo Studio', {
        x: 0.88,
        y: 6.72,
        w: 3.2,
        h: 0.22,
        fontFace: 'Arial',
        fontSize: 9,
        color: deck.theme.foreground,
        transparency: 44,
        margin: 0
      });
    } else {
      slide.addText(item.title || deck.title, {
        x: 0.85,
        y: 0.65,
        w: 11.55,
        h: 0.64,
        fontFace: 'Arial',
        fontSize: 26,
        bold: true,
        color: deck.theme.foreground,
        margin: 0,
        fit: 'shrink'
      });
      if (item.body.length)
        slide.addText(
          item.body.map(text => ({ text, options: { bullet: { indent: 18 }, hanging: 3 } })),
          {
            x: 1,
            y: 1.72,
            w: 10.8,
            h: 4.6,
            fontFace: 'Arial',
            fontSize: 20,
            breakLine: true,
            color: deck.theme.foreground,
            margin: 0.06,
            paraSpaceAfterPt: 16,
            fit: 'shrink'
          }
        );
      slide.addText(`${index + 1} / ${deck.slides.length}`, {
        x: 11.68,
        y: 6.66,
        w: 0.7,
        h: 0.2,
        fontFace: 'Arial',
        fontSize: 9,
        color: deck.theme.foreground,
        transparency: 44,
        align: 'right',
        margin: 0
      });
    }
    if (item.notes) slide.addNotes(item.notes);
  });
  return { name: `${fileName(deck.title)}.pptx`, data: await pptx.write({ outputType: 'nodebuffer' }) };
};

module.exports = { presentation };
