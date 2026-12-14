function createFilm(canvas, layer, Path2D, story, image = null) {
  const { prompt, title, subtitle, color, bpm } = story;
  const W = 1920, H = 1080, fps = 60, beat = 60 / bpm;
  const launch = prompt ? 9 : 1;
  const frames = Math.round((launch + 7) * beat * fps);
  const ink = '#101116', paper = '#ede9de';
  const [red, green, blue] = color.slice(1).match(/../g).map(hex => parseInt(hex, 16));
  const buttonInk = .299 * red + .587 * green + .114 * blue < 120 ? paper : ink;
  const g = canvas.getContext('2d'), tau = 2 * Math.PI, { sin, cos, exp, PI } = Math;
  const clamp = x => Math.min(1, Math.max(0, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const ramp = (t, a, b) => clamp((t - a) / (b - a));
  const smooth = t => t * t * (3 - 2 * t);
  const ease = t => 1 - (1 - t) ** 3;
  const S = (t, a, b) => smooth(ramp(t, a, b));
  const out = (t, a, b) => ease(ramp(t, a, b));
  function hash(i) {
    const v = sin(377.12 * i + 6.71) * 43871.94;
    return v - Math.floor(v);
  }

  function path(c, d, paint, width = 0) {
    const p = new Path2D(d);
    if (width) {
      c.strokeStyle = paint;
      c.lineWidth = width;
      c.stroke(p);
    } else {
      c.fillStyle = paint;
      c.fill(p);
    }
  }
  function gradient(c, x, y, X, Y, stops) {
    const v = c.createLinearGradient(x, y, X, Y);
    for (const [p, k] of stops) v.addColorStop(p, k);
    return v;
  }
  function disk(c, x, y, r, paint, width = 0) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    if (width) {
      c.strokeStyle = paint;
      c.lineWidth = width;
      c.stroke();
    } else {
      c.fillStyle = paint;
      c.fill();
    }
  }
  function rect(x, y, w, h, r, paint, stroke = 0) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    if (stroke) {
      g.lineWidth = stroke;
      g.strokeStyle = paint;
      g.stroke();
    } else {
      g.fillStyle = paint;
      g.fill();
    }
  }
  function glow(x, y, r, k) {
    const v = g.createRadialGradient(x, y, 0, x, y, r);
    v.addColorStop(0, k);
    v.addColorStop(1, k.slice(0, 7) + '00');
    g.fillStyle = v;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function portrait() {
    const figure=layer(1200,1240), c=figure.getContext('2d');
    const P=(d,k,w)=>path(c,d,k,w), L=(x,y,X,Y,...a)=>gradient(c,x,y,X,Y,a);
    const black=ink,silk=L(200,700,668,247,[0,'#121318'],[.54,'#383d47'],[.78,'#191c23'],[1,'#0a0c11']);
    const metal=L(222,326,240,493,[0,'#626b77'],[.22,'#f7faff'],[.38,'#8b9aa9'],[.6,'#25292e'],[.86,'#d3d7d6'],[1,'#fff6ec']);

    function drawFace() {
      P('M492 500 Q820 514 1067 760 L1161 1116 580 1160Z',black);
      P('M222 374 C227 167 376 61 569 77 C777 84 870 227 888 405 L958 712 Q763 758 590 732 L258 638Z',silk);
      P('M266 264 Q191 344 218 445 Q211 478 161 525 C140 546 147 556 171 562 L201 569 Q200 584 188 599 Q184 607 199 615 Q187 629 209 635 C226 650 197 696 241 706 Q268 710 360 700 Q404 706 415 842 L405 923 762 836 Q657 690 678 460 L594 237Z',L(165,470,654,688,[0,'#f7dcc1'],[.4,'#f0b794'],[.85,'#b95b40']));
      P('M231 450 L541 402 Q439 508 287 553 L200 569 L176 563 Q224 550 231 450Z','#dc8867');
      P('M286 703 Q436 671 535 535 L670 540 702 758 415 842 Q407 718 360 700Z','#91452e');
      P('M358 698 Q461 648 519 539 L552 545 Q494 680 396 743Z','#261819');
      P('M182 550 Q191 543 211 549 L202 552Z','#5d2b22');
      P('M187 604 Q196 587 209 592 L248 606 Q222 635 195 627 Q191 624 199 615Z','#b02a1c');
      P('M188 606 L243 606 211 612 199 615Z','#351b1b');
      P('M197 625 L220 620 210 625Z','#fdaf8e');
      P('M224 658 L257 645 227 648Z','#bf7050');
    }

    function drawHair() {
      P('M200 367 C198 217 341 60 546 65 C764 62 870 191 889 396 Q903 551 971 655 L956 646 984 691 830 719 739 724 689 730 622 728 Q562 727 493 714 Q547 566 488 352 L428 370 406 307 407 369 284 388 278 350 265 390 198 399Z',L(446,111,879,642,[0,'#121319'],[.32,'#20232b'],[.58,'#0b0c10'],[1,'#17181e']));
      P('M204 364 Q294 192 502 150 Q245 229 213 388Z','#32353e');
      P('M409 106 C714 8 809 212 847 322 Q716 111 409 106Z','#2e3037');
      P('M721 186 C821 289 810 570 919 684 Q846 648 818 537 Q813 636 866 699 Q763 634 761 390Z','#090b10');
      for(let i=0;i<25;i++){
        const d=i*6.3;
        P(`M${437+d} 94 Q${712+d} ${106+i*2} ${760+d} ${432+i} Q${789+d} 617 ${905+d} ${657-1.6*i}`,i%7===1?'#53555d':'#252831',i%5===0?1.7:.9);
      }
      P('M447 192 Q393 228 413 419 Q368 249 447 192 M333 221 Q271 301 248 417 Q255 293 333 221','#0c0e13');
      P('M495 302 Q509 617 413 726 Q499 666 522 554 L502 727 Q625 646 582 328Z','#101116');
      P('M528 285 Q536 608 446 712 M887 424 Q916 570 1031 658 M865 350 Q949 603 1103 594 M412 159 Q242 201 178 348','#14161b',2.6);
    }

    function drawVisor() {
      P('M160 398 Q159 363 205 352 Q321 331 565 331 Q655 329 686 324 L677 359 498 404 Q371 442 311 492 Q274 522 208 514 Q162 504 160 398Z',metal);
      P('M174 402 Q174 369 210 367 Q333 345 562 343 L570 365 Q455 398 304 485 Q252 521 202 494 Q170 476 174 402Z',L(327,353,344,495,[0,'#0c1016'],[.34,'#43596a'],[.47,'#95aab1'],[.51,'#b8c5ca'],[.54,'#12141b'],[.92,'#06070a'],[1,'#393c47']));
      P('M204 376 Q249 362 327 363 L248 421 181 441 Q181 394 204 376Z','#d4e4e935');
      P('M203 448 Q219 427 248 436 L251 442 262 439 294 442 Q241 457 203 448Z',color);
      P('M420 376 L512 348 499 357 435 381Z M535 334 L667 330 656 336Z','#f4ffff');
      disk(c,582,351,5,'#252a31');disk(c,583,350,2,'#fff');
      P('M672 308 Q679 455 581 579 Q664 489 668 301Z','#12131a');
    }

    function drawJacket() {
      P('M135 1144 Q184 980 293 931 Q265 870 226 841 L258 766 Q541 801 680 676 L669 625 Q947 571 1073 787 Q1094 851 1026 934 L1200 1116 1200 1240 105 1240Z',L(236,814,996,1106,[0,'#32343c'],[.36,'#11131a'],[.71,'#282e37'],[1,'#08090d']));
      P('M258 768 Q551 789 680 676 L669 625 Q762 609 858 646 Q595 860 316 857 L227 841Z','#111218');
      P('M678 625 Q948 575 1071 789 Q984 700 784 710 L853 649Z','#434851');
      P('M1028 920 Q759 891 451 1065 Q754 817 1035 901Z M308 946 Q415 917 530 907 L460 933Z','#080b10');
      P('M736 791 Q913 749 1018 812 Q864 785 736 791Z M207 1033 Q282 929 432 925Z','#535865');
      P('M245 817 Q438 864 658 757 M286 949 Q456 909 552 909 M782 636 Q1011 650 1062 784 M581 1028 Q872 883 1048 944','#747a80',1.5);
      P('M280 850 L365 1120 351 1122 267 851Z','#090c10'); P('M273 851 L351 1106','#757d85',2);
      disk(c,365,875,13,metal);disk(c,365,875,7,black);
      P('M365 875 Q404 891 400 966 Q392 1077 440 1112','#0c0d10',8);
      P('M370 875 Q406 893 401 966 Q400 1030 421 1080','#969797',1.6);
      P('M391 965 L411 961 417 1012 398 1016Z',color);
    }

    drawFace();
    drawHair();
    drawVisor();
    drawJacket();
    return figure;
  }

  const figure = image || portrait();
  function fitImage(ctx, cx, cy, width, height) {
    const w = figure.naturalWidth || figure.width, h = figure.naturalHeight || figure.height;
    const scale = Math.min(width / w, height / h);
    ctx.drawImage(figure, cx - w * scale / 2, cy - h * scale / 2, w * scale, h * scale);
  }
  const texture = layer(480, 270), tc = texture.getContext('2d');
  const grain = tc.createImageData(480, 270);
  for (let i = 0; i < grain.data.length; i += 4) {
    const v = hash(i) * 255;
    grain.data.set([v, v, v, 12], i);
  }
  tc.putImageData(grain, 0, 0);
  function paperGrain(ctx) {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) ctx.drawImage(texture, x * 480, y * 270);
    }
  }
  function thumbnail() {
    const card = layer(900, 1080), a = card.getContext('2d');
    a.fillStyle = paper;
    a.fillRect(0, 0, 900, 1080);
    disk(a, 340, 499, 385, color);
    if (image) fitImage(a, 465, 540, 770, 960);
    else a.drawImage(figure, -68, 0);
    paperGrain(a);
    return card;
  }
  const card = prompt ? thumbnail() : null;

  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const split = text => segmenter ? Array.from(segmenter.segment(text), s => s.segment) : Array.from(text);
  const sans = 'Arial, "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Noto Sans CJK SC", sans-serif';
  const serif = '"Times New Roman", "Songti SC", SimSun, "Noto Serif CJK SC", serif';
  function layout(text, style, family, maxSize, wrapSize, width) {
    const chars = split(text);
    const font = size => `${style} ${size}px ${family}`;
    g.font = font(100);
    const widths = chars.map(c => g.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let cut = chars.length;
    if (total * wrapSize > width * 100) {
      let best = Infinity, left = 0;
      for (let i = 1; i < chars.length; i++) {
        left += widths[i - 1];
        const word = /[a-z0-9]$/i.test(chars[i - 1]) && /^[a-z0-9]/i.test(chars[i]);
        const score = Math.abs(total / 2 - left) + (word ? total * .28 : 0);
        if (score < best) { best = score; cut = i; }
      }
    }
    const rows = [chars.slice(0, cut)];
    if (cut < chars.length) rows.push(chars.slice(cut));
    const measure = row => Math.max(g.measureText(row.join('')).width,
      row.reduce((sum, ch) => sum + g.measureText(ch).width, 0));
    const widest = Math.max(...rows.map(measure));
    const size = Math.floor(Math.min(maxSize, width * 100 / widest));
    g.font = font(size);
    const lines = rows.map(row => {
      // 中英混排时，整行的边界可能只包含首个字体的字形。
      const glyphs = row.map(ch => g.measureText(ch));
      const ascent = Math.max(...glyphs.map(m => m.actualBoundingBoxAscent));
      const descent = Math.max(...glyphs.map(m => m.actualBoundingBoxDescent));
      return { row, ascent, descent, advances: glyphs.map(m => m.width) };
    });
    const leading = size * 1.15;
    const height = lines[0].ascent + leading * (lines.length - 1) + lines[lines.length - 1].descent;
    return { lines, font: g.font, size, leading, height, chars };
  }
  g.save();
  const message = prompt && layout(prompt, 'normal', sans, 46, 36, 860);
  const heading = layout(title, 'bold', sans, 340, 132, 802);
  const caption = subtitle && layout(subtitle, 'italic', serif, Math.min(68, heading.size * .48), 36, 798);
  g.restore();
  const times = prompt ? message.chars.map((ch, i) =>
    .085 + .087 * hash(i + 31) + (ch === ' ' ? .115 : 0)) : [];
  const total = times.reduce((a, x) => a + x, 0);
  const duration = Math.min(3.86, times.length * .55);
  let sum = 0;
  const keys = times.map(v => 3.6 + duration * (sum += v) / total);

  function type(b, n) {
    g.font = message.font;
    g.fillStyle = '#f8f9fc';
    let y = 502 - message.height / 2 + message.lines[0].ascent;
    for (const { row } of message.lines) {
      const txt = row.slice(0, n).join('');
      if (txt) g.fillText(txt, 551, y);
      if (n <= row.length) {
        if (b >= 3.28 && b < 8.75 && (b < keys[keys.length - 1] || sin(11 * b) > 0)) {
          rect(557 + g.measureText(txt).width, y - message.size * .84, 3, message.size * 1.08, 1, '#a7c7ff');
        }
        break;
      }
      n -= row.length;
      y += message.leading;
    }
  }

  function edge(top) {
    const h = top ? 1 : -1, side = top ? 408 : 672;
    const p = [[356, 540], [356, side + h * 44]];
    for (let i = 1; i <= 18; i++) {
      const t = i * PI / 36;
      p.push([400 - 44 * cos(t), side + h * 44 * (1 - sin(t))]);
    }
    p.push([1520, side]);
    for (let i = 1; i <= 18; i++) {
      const t = i * PI / 36;
      p.push([1520 + 44 * sin(t), side + h * 44 * (1 - cos(t))]);
    }
    p.push([1564, 596], [1486, 596]);
    const len = p.slice(1).map(([x, y], i) => Math.hypot(x - p[i][0], y - p[i][1]));
    const length = len.reduce((s, l) => s + l, 0);
    return u => {
      let d = clamp(u) * length;
      for (let i = 0; i < len.length; i++) {
        if (d <= len[i] || i === len.length - 1) return p[i].map((z, j) => mix(z, p[i + 1][j], d / len[i]));
        d -= len[i];
      }
    };
  }
  const topEdge = prompt && edge(true), bottomEdge = prompt && edge(false);
  function trail(trace, k, b) {
    const u = S(b, -.25, 2), fade = 1 - S(b, 1.94, 2.37);
    if (!fade) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const [x, y] = trace(u);
    let prev = [x, y];
    for (let i = 1; i <= 76; i++) {
      const next = trace(u - i * .0038);
      g.globalAlpha = fade * (1 - i / 76) ** 2;
      g.lineWidth = 4;
      g.strokeStyle = k;
      g.beginPath();
      g.moveTo(...prev);
      g.lineTo(...next);
      g.stroke();
      prev = next;
    }
    g.globalAlpha = fade;
    glow(x, y, 135, k + '68');
    glow(x, y, 24, k + 'ff');
    disk(g, x, y, 4, '#fff');
    g.restore();
  }
  function pointer(x, y, scale) {
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    g.lineJoin = 'round';
    const d = 'M0 0 L4 49 16 37 25 58 35 53 25 33 44 33Z';
    path(g, d, '#08090c', 6);
    path(g, d, '#fff');
    g.restore();
  }
  function wave(x, y, b, at, k, max) {
    const w = ramp(b, at, at + 1);
    if (!w || w === 1) return;
    g.save();
    g.globalAlpha = .75 * (1 - w) ** 2;
    disk(g, x, y, 43 + max * ease(w), k, 3);
    g.restore();
  }
  function input(b) {
    const dock = S(b, 2.35, 3.38), drag = S(b, 1.22, 2.69);
    const down = S(b, 8.83, 9) - S(b, 9, 9.22);
    const t = Math.max(0, b - 3.38), spring = sin(19 * t) * exp(-6 * t);
    const x = mix(-143, 466, drag) - 7 * dock, y = mix(870, 355, drag) + 147 * dock + 12 * spring;
    const w = 230 - 120 * dock - 12 * spring, h = 1.2 * w;
    g.save();
    g.translate(960, 540);
    const k = .94 + .06 * out(b, -.1, 1.65);
    g.scale(k, k);
    g.translate(-960, -540 + 30 * (1 - out(b, -.1, 1.65)));
    g.shadowColor = '#000a';
    g.shadowBlur = 68;
    g.shadowOffsetY = 22;
    rect(356, 408, 1208, 264, 44, gradient(g, 356, 408, 1470, 730,
      [[0, '#232831'], [.53, '#181b22'], [1, '#242126']]));
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    g.shadowColor = 'transparent';
    rect(356, 408, 1208, 264, 44, gradient(g, 356, 406, 1550, 696,
      [[0, '#75899f'], [.37, '#474d58'], [.7, '#393944'], [1, '#a37b65']]), 2);
    trail(topEdge, '#65abff', b);
    trail(bottomEdge, '#ff873e', b);
    const n = keys.filter(key => b >= key).length;
    type(b, n);
    g.lineCap = 'round';
    path(g, 'M409 618 H443 M426 601 V635', '#e4e6ee', 3);
    const bx = 1486, by = 596;
    const flash = Math.round(140 * (S(b, 1.6, 2) - S(b, 2, 2.6)));
    glow(bx, by, 158, '#ffc78b' + flash.toString(16).padStart(2, '0'));
    wave(bx, by, b, 2, '#fff2dc', 155);
    wave(bx, by, b, launch, color, 232);
    g.save();
    g.translate(bx, by);
    g.scale(1 - .18 * down, 1 - .18 * down);
    disk(g, 0, 0, 46, b >= launch ? color : n ? '#f9f8f4' : '#acb1bb');
    if (b >= launch) rect(-13, -13, 26, 26, 4, buttonInk);
    else path(g, 'M0 19 V-18 M-16 -2 L0 -18 16 -2', '#16181c', 5);
    g.restore();
    if (b >= 1.22) {
      g.save();
      g.translate(x, y);
      g.rotate(-.21 * (1 - dock) + .028 * spring);
      g.shadowColor = '#040609a0';
      g.shadowBlur = 38 * (1 - dock);
      g.shadowOffsetY = 12 * (1 - dock);
      rect(-w / 2, -h / 2, w, h, 15, paper);
      g.shadowColor = 'transparent';
      g.clip();
      g.drawImage(card, -w / 2, -h / 2, w, h);
      g.restore();
    }
    if (b >= 1.22 && b < 9.55) {
      const leave = S(b, 3.28, 4.67), send = S(b, 7.14, 8.82);
      const px = mix(x + .31 * w, 951 + 23 * sin(b), leave);
      const py = mix(y + .23 * h, 753 + 11 * cos(b), leave);
      g.save();
      g.globalAlpha = 1 - S(b, 9.09, 9.55);
      pointer(mix(px, 1491, send), mix(py, 599, send) - 68 * sin(PI * leave) - 38 * sin(PI * send), 1 - .15 * down);
      g.restore();
    }
    g.restore();
  }

  function lettering(beatsSinceLaunch) {
    const gap = caption ? Math.min(52, heading.size * .32) : 0;
    const top = 503 - (heading.height + gap + (caption ? caption.height : 0)) / 2;
    g.fillStyle = ink;
    g.font = heading.font;
    let y = top + heading.lines[0].ascent, index = 0;
    for (const { row, descent, advances } of heading.lines) {
      g.save();
      g.beginPath();
      g.rect(0, 0, W, y + descent + 3);
      g.clip();
      let x = 80;
      for (let i = 0; i < row.length; i++) {
        const delay = .46 * index++ / Math.max(1, heading.chars.length - 1);
        const u = out(beatsSinceLaunch, 2.74 + delay, 3.79 + delay);
        g.fillText(row[i], x, y + (heading.leading + 12) * (1 - u));
        x += advances[i];
      }
      g.restore();
      y += heading.leading;
    }
    if (caption) {
      const appear = S(beatsSinceLaunch, 3.1, 4.24);
      g.globalAlpha = appear;
      g.font = caption.font;
      y = top + heading.height + gap + caption.lines[0].ascent + 24 * (1 - appear);
      for (const { row } of caption.lines) {
        g.fillText(row.join(''), 84, y);
        y += caption.leading;
      }
      g.globalAlpha = 1;
    }
  }
  function poster(beatsSinceLaunch, X, Y, sun) {
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    disk(g, X, Y, sun, color);
    const settle = out(beatsSinceLaunch, 2.12, 4.33);
    g.save();
    g.translate(227 * (1 - settle), 125 * (1 - settle) - 15 * S(beatsSinceLaunch, 3, 5));
    if (image) {
      fitImage(g, 1450, 550, 800, 930);
    } else {
      g.translate(938, 0);
      g.drawImage(figure, 0, 0);
      const glint = S(beatsSinceLaunch, 3.31, 4.97);
      if (glint > 0 && glint < 1) {
        g.globalAlpha = .8 * sin(PI * glint);
        glow(192 + 340 * glint, 365 - 20 * glint, 51, '#e4f7ffff');
      }
    }
    g.restore();
    lettering(beatsSinceLaunch);
    paperGrain(g);
  }

  function draw(frame) {
    const b = frame / fps / beat, beatsSinceLaunch = b - launch;
    const dx = prompt ? 1632 : 960, dy = prompt ? 596 : 540;
    const camera = S(beatsSinceLaunch, .12, 2.45), push = 1 + .088 * S(b, 0, launch);
    const zoom = push * Math.pow(16, ramp(beatsSinceLaunch, .34, 2.82) ** 2.6);
    const X = mix(960 + (dx - 960) * push, 1310, camera);
    const Y = mix(540 + (dy - 540) * push, 498, camera);
    const sun = 3 + 10 * S(beatsSinceLaunch, .17, .72) + 384 * S(beatsSinceLaunch, 1.36, 2.86);
    const iris = sun + 1180 * ramp(beatsSinceLaunch, 2.02, 3.02) ** 2;
    g.save();
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    if (iris < 1490) {
      g.fillStyle = '#090b10';
      g.fillRect(0, 0, W, H);
      glow(367, 442, 830, '#2444794b');
      glow(1644, 661, 691, color + '25');
      g.save();
      g.translate(X, Y);
      g.scale(zoom, zoom);
      g.translate(-dx, -dy);
      for (let i = -32; i <= 18; i++) for (let j = -11; j <= 11; j++) {
        if (!i && !j) continue;
        const px = X + i * 56 * zoom, py = Y + j * 56 * zoom;
        if (px < -20 || px > 1940 || py < -20 || py > 1100) continue;
        const x = dx + i * 56, y = dy + j * 56;
        const distance = Math.hypot(x - (prompt ? 1486 : dx), y - dy) - 680 * beatsSinceLaunch;
        const ripple = exp(-distance * distance / 5200);
        g.globalAlpha = .16 + .22 * hash(i * 57 + j) + .48 * ripple;
        disk(g, x, y, 1.85 + 2.4 * ripple, '#a6b8d1');
      }
      g.globalAlpha = 1;
      if (prompt) input(b);
      g.restore();
      g.save();
      g.globalAlpha = .7 * (S(beatsSinceLaunch, prompt ? 0 : -1.5, .38) - S(beatsSinceLaunch, 1.28, 2.44));
      glow(X, Y, 138, color + 'a6');
      g.restore();
      if (!prompt) wave(X, Y, b, 0, '#c3d5ff', 135);
      wave(X, Y, beatsSinceLaunch, .32, color, 75);
      disk(g, X, Y, sun, beatsSinceLaunch < .22 ? '#a6b8d1' : color);
    }
    if (beatsSinceLaunch > 2.02) {
      g.beginPath();
      g.arc(X, Y, iris, 0, tau);
      g.clip();
      poster(beatsSinceLaunch, X, Y, sun);
    }
    g.restore();
  }

  function sound(rate = 48000) {
    const data = new Float32Array(Math.round(rate * frames / fps));
    let seed = 9301;
    const noise = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2147483648) - 1;
    function add(b, len, fn) {
      const start = Math.round(b * beat * rate);
      for (let i = 0; i < len * rate && start + i < data.length; i++) data[start + i] += fn(i / rate);
    }
    function thud(b, amp, f) {
      add(b, .54, t => amp * (1 - exp(-790 * t)) * exp(-10 * t) * sin(tau * (f * t + 2.15 * (1 - exp(-46 * t)))));
    }
    function tap(b, k, amp) {
      let last = 0;
      add(b, .11, t => {
        const n = noise(), s = (n - last) * .35;
        last = n;
        return amp * (s * exp(-155 * t) + .65 * sin(tau * k * t) * exp(-104 * t)
          + .36 * sin(tau * k * 2.74 * t) * exp(-190 * t));
      });
    }
    function rush(at, beats, amp) {
      const len = beats * beat;
      let lp = 0, hp = 0;
      add(at, len, t => {
        lp += .16 * (noise() - lp);
        hp += .042 * (lp - hp);
        return (lp - hp) * amp * sin(PI * t / len) ** 3;
      });
    }
    thud(0, .37, 63);
    if (prompt) {
      rush(.32, 2.56, .28);
      rush(1.5, 1.77, .18);
      for (const i of [2, 4, 6]) thud(i, .37, 63);
      tap(2, 484, .26);
      tap(3.36, 328, .4);
      thud(3.36, .32, 109);
      keys.forEach((k, i) => tap(k, 420 + hash(i) * 320, .1 + hash(i + 32) * .09));
      tap(launch, 821, .36);
      tap(launch + .12, 473, .21);
      tap(launch + .32, 1320, .16);
    }
    rush(launch + .48, 3.33, .74);
    for (const i of [0, 1, 5]) thud(launch + i, .37, 63);
    thud(launch + 3, .69, 54);
    [220, 329.63, 440, 554.37, 659.25].forEach((f, i) =>
      add(launch + 3 + i * .105, 1.75, t => .063 * sin(tau * f * t) * (1 - exp(-75 * t)) * exp(-2.4 * t)));
    for (let i = 0; i < data.length; i++) {
      data[i] = .9 * Math.tanh(1.38 * data[i]) * clamp((data.length - i - 1) / (.18 * rate));
    }
    return data;
  }
  return { draw, sound, frames, fps, bpm, beat };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createFilm };
