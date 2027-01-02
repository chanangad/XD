// Keeps names exact on a translated page. Runs before Google Translate loads
// (this file comes before i18n.js).
//
// Each brand, unit or setting name is put in its own <span>, but NOT shielded
// from Google: a shielded word splits its sentence, and Google then
// translates the pieces apart ("Unter Datenquelle, auswählen AAPS"). Instead
// Google translates the whole sentence and keeps the span as an inline tag;
// once it has, the span's words are replaced with the right ones: the brand
// as written, or the setting's name as the watch face (and Garmin Connect)
// shows it in that language. Then the span is shielded, so Google leaves it.
(function () {
  var G = __DATA__;

  var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT|SELECT|OPTION|TITLE|CODE|PRE|KBD|SVG|BUTTON)$/;
  var WORD = /[A-Za-z0-9_\u00C0-\u024F]/;
  var TEXT_BLOCK = "p, li, h1, h2, h3, h4, h5, h6, td, th, dd, dt, figcaption, summary, blockquote, label, a, strong, b, em";

  function siteLang() {
    try {
      if (typeof getStoredLang === "function") return getStoredLang();
      return localStorage.getItem("xdrip-lang") || "en";
    } catch (e) {
      return "en";
    }
  }

  function isShielded(el) {
    for (; el && el.nodeType === 1; el = el.parentNode) {
      if (SKIP.test(el.tagName.toUpperCase())) return true;
      if (el.classList.contains("notranslate") || el.getAttribute("translate") === "no") return true;
      if (el.hasAttribute("data-g") || el.hasAttribute("data-k") || el.hasAttribute("data-p")) return true;
    }
    return false;
  }

  function shield(el) {
    el.classList.add("notranslate");
    el.setAttribute("translate", "no");
  }

  // English text -> {id} for a setting (and its name without the unit in
  // brackets: "Base Basal Rate" for "Base Basal Rate (U/h)"), or {} to keep.
  var TERMS = {};
  Object.keys(G.settings).forEach(function (id) {
    var en = G.settings[id].en;
    TERMS[en] = { id: id, bare: false };
    var bare = en.replace(/\s*\([^)]*\)\s*$/, "");
    if (bare !== en && !TERMS[bare]) TERMS[bare] = { id: id, bare: true };
  });
  var RE = null;
  function buildPattern(lang) {
    var keep = G.always.concat(G.otherScript.indexOf(lang) >= 0 ? G.brands : []);
    keep.forEach(function (k) {
      if (!TERMS[k]) TERMS[k] = {};
    });
    var list = Object.keys(TERMS).sort(function (a, b) { return b.length - a.length; });
    RE = new RegExp(list.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|"), "g");
  }

  function wordFor(el, lang) {
    var p = el.getAttribute("data-p");
    if (p) return G.phrases[p][lang] || p;
    var id = el.getAttribute("data-g");
    if (!id) return el.getAttribute("data-k");
    var row = G.settings[id] || G.choices[id];
    var w = (lang !== "en" && row[lang]) || row.en;
    return el.hasAttribute("data-g-bare") ? w.replace(/\s*[(（][^)）]*[)）]\s*$/, "") : w;
  }

  function tag(el, text) {
    var t = TERMS[text];
    if (t && t.id) {
      el.setAttribute("data-g", t.id);
      if (t.bare) el.setAttribute("data-g-bare", "");
    } else {
      el.setAttribute("data-k", text);
    }
  }

  function wrapText(node) {
    var text = node.nodeValue;
    RE.lastIndex = 0;
    var m, last = 0, frag = null;
    while ((m = RE.exec(text))) {
      var s = m.index, e = s + m[0].length;
      if ((s > 0 && WORD.test(text[s - 1])) || (e < text.length && WORD.test(text[e]))) continue;
      // Not inside an address ("/sgv.json?count=24", "mynightscout.com").
      if ((s > 0 && /[\/@.-]/.test(text[s - 1])) || (e < text.length && /[\/?=&@]|\.\w/.test(text.slice(e, e + 2)))) continue;
      if (!frag) frag = document.createDocumentFragment();
      if (s > last) frag.appendChild(document.createTextNode(text.slice(last, s)));
      var span = document.createElement("span");
      span.textContent = m[0];
      tag(span, m[0]);
      frag.appendChild(span);
      last = e;
    }
    if (!frag) return;
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }

  function mark() {
    // Code and addresses are never translated. Google handles <code> badly
    // in a sentence, shielded or not: it moves it, or puts a made-up number
    // in its place ("auf Port 10 aktiviert. 28891"). A plain span it keeps in
    // place, like the names, so inline code becomes a span that looks the
    // same and is restored the same way. Blocks are simply shielded.
    document.querySelectorAll("pre, .code-block").forEach(shield);
    document.querySelectorAll("code, kbd").forEach(function (el) {
      if (el.closest("pre, .code-block") || el.children.length) {
        shield(el);
        return;
      }
      var cs = window.getComputedStyle(el);
      var span = document.createElement("span");
      ["fontFamily", "fontSize", "backgroundColor", "border", "borderRadius", "padding", "color", "whiteSpace"]
        .forEach(function (k) { span.style[k] = cs[k]; });
      span.textContent = el.textContent;
      span.setAttribute("data-k", el.textContent);
      el.parentNode.replaceChild(span, el);
    });
    // Phrases written by hand for each language ("Buy me a coffee"), where
    // they stand alone: a link, a button, a heading.
    document.querySelectorAll("a, button, h1, h2, h3, h4").forEach(function (el) {
      Array.prototype.slice.call(el.childNodes).forEach(function (n) {
        if (n.nodeType !== 3) return;
        var key = n.nodeValue.replace(/[\u2600-\u27BF\uFE0F]/g, "").trim();
        if (!G.phrases[key]) return;
        var i = n.nodeValue.indexOf(key);
        var span = document.createElement("span");
        span.textContent = key;
        span.setAttribute("data-p", key);
        var after = n.splitText(i);
        after.nodeValue = after.nodeValue.slice(key.length);
        el.insertBefore(span, after);
      });
    });
    // Names shielded by hand in the page split their sentence the same way;
    // treat them like the rest. The topbar logo and the picker stay as they are.
    document.querySelectorAll("span.notranslate, strong.notranslate").forEach(function (el) {
      if (el.children.length || !el.parentNode.closest(TEXT_BLOCK) || el.closest(".topbar, [data-lang-picker]")) return;
      el.classList.remove("notranslate");
      el.removeAttribute("translate");
      tag(el, el.textContent.trim());
    });
    // A choice inside a setting ("Heart Rate", "None"), where it stands alone
    // in bold: everyday words, so they are never looked for in running text.
    var choices = {};
    Object.keys(G.choices).forEach(function (id) { choices[G.choices[id].en] = id; });
    document.querySelectorAll("strong, b, em").forEach(function (el) {
      var t = el.textContent.trim();
      if (choices[t] && !el.children.length && !isShielded(el)) el.setAttribute("data-g", choices[t]);
    });
    // An option Garmin Connect lists in English ("IOB (AAPS)") stays English,
    // even where a setting has the same name.
    var options = {};
    G.options.forEach(function (o) { options[o] = true; });
    document.querySelectorAll("strong, b, em").forEach(function (el) {
      var t = el.textContent.trim();
      if (options[t] && !el.children.length && !isShielded(el)) el.setAttribute("data-k", t);
    });
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue.trim() || isShielded(n.parentNode)) return NodeFilter.FILTER_REJECT;
        RE.lastIndex = 0;
        return RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(wrapText);
    // How often each marked name occurs in each block, in English: Google
    // sometimes repeats a name ("AAPSAAPSAAPS"), and dedupe() trims it back.
    var seen = [];
    document.querySelectorAll("[data-k], [data-g], [data-p]").forEach(function (el) {
      var b = blockOf(el);
      if (seen.indexOf(b) < 0) seen.push(b);
    });
    seen.forEach(function (b) {
      var marked = b.querySelectorAll("[data-k], [data-g], [data-p]");
      var en = {}, text = b.textContent;
      Array.prototype.forEach.call(marked, function (el) {
        var k = keyOf(el);
        if (en[k] !== undefined) return;
        en[k] = el.hasAttribute("data-k") ? count(text, k) : 0;
        en["#" + k] = (en["#" + k] || 0);
      });
      Array.prototype.forEach.call(marked, function (el) { en["#" + keyOf(el)]++; });
      b.__en = en;
    });
  }

  var BLOCKS = "p, li, h1, h2, h3, h4, td, dd, figcaption";
  // The paragraph a marked name sits in: a text block, or else its parent
  // (cards that hold text straight in a span or div).
  function blockOf(el) {
    return el.closest(BLOCKS) || el.parentElement;
  }
  function keyOf(el) {
    return el.getAttribute("data-k") || el.getAttribute("data-g") || el.getAttribute("data-p");
  }
  function count(text, word) {
    return text.split(word).length - 1;
  }
  function marked(n) {
    return n && n.nodeType === 1 && (n.hasAttribute("data-k") || n.hasAttribute("data-g") || n.hasAttribute("data-p"));
  }
  // The marked node just before or after el, skipping empty text and
  // Google's <font> wrappers.
  function neighbour(el, dir) {
    var n = el[dir];
    while (n && ((n.nodeType === 3 && !n.nodeValue.trim()) || (n.nodeType === 1 && n.tagName === "FONT" && !n.textContent.trim()))) n = n[dir];
    return n;
  }

  // Google repeats a marked name: it clones the tag ("AAPSAAPSAAPS"), or
  // writes the name in plain text as well ("制限されていGarmin。"), or leaves
  // a stump before it ("LoopF LoopFace"). Remove what English didn't have.
  function dedupe(block) {
    var en = block.__en;
    if (!en) return;
    var spans = Array.prototype.slice.call(block.querySelectorAll("[data-k], [data-g], [data-p]"));
    // A name right next to itself ("DexcomDexcom", "AAPSAAPS") is always
    // one too many, whatever the counts say.
    spans.forEach(function (el) {
      if (!el.parentNode) return;
      var w = el.textContent.trim();
      var prev = neighbour(el, "previousSibling");
      var prevText = prev ? prev.textContent.replace(/\s+$/, "") : "";
      if ((marked(prev) && keyOf(prev) === keyOf(el)) || (w && prevText.slice(-w.length) === w)) {
        el.parentNode.removeChild(el);
      }
    });
    spans = spans.filter(function (el) { return el.parentNode; });
    Object.keys(en).forEach(function (k) {
      if (k.charAt(0) === "#") return;
      var mine = spans.filter(function (el) { return keyOf(el) === k && el.parentNode; });
      var extraSpans = mine.length - en["#" + k];
      var extraText = en[k] ? count(block.textContent, k) - en[k] : 0;
      var extra = Math.max(extraSpans, extraText);
      // First the copies right next to a marked name, then from the end.
      var order = mine.filter(function (el) {
        return marked(neighbour(el, "previousSibling")) || marked(neighbour(el, "nextSibling"));
      }).concat(mine.slice().reverse());
      for (var i = 0; i < order.length && extra > 0; i++) {
        if (!order[i].parentNode) continue;
        order[i].parentNode.removeChild(order[i]);
        extra--;
      }
    });
    // A stump of the name just before it: "LoopF LoopFace".
    block.querySelectorAll("[data-k]").forEach(function (el) {
      var w = el.getAttribute("data-k"), prev = el.previousSibling;
      while (prev && prev.nodeType === 1 && prev.tagName === "FONT" && prev.lastChild) prev = prev.lastChild;
      if (!prev || prev.nodeType !== 3) return;
      var m = prev.nodeValue.match(/([A-Za-z+]{3,})\s*$/);
      if (m && m[1] !== w && w.indexOf(m[1]) === 0) prev.nodeValue = prev.nodeValue.slice(0, m.index);
    });
  }

  // Google drops the spaces on either side of shielded code, and a comma or
  // full stop right after it ("port28891", "sgv.jsonURL"). Move them inside
  // a shielded span around the code.
  function keepSpaces() {
    document.querySelectorAll("code.notranslate, kbd.notranslate").forEach(function (el) {
      var host = el;
      while (host.parentNode && /^(STRONG|B|EM|A)$/.test(host.parentNode.tagName) && host.parentNode.childNodes.length === 1) {
        host = host.parentNode;
      }
      if (!host.parentNode || !host.parentNode.closest("p, li, td, dd, h1, h2, h3, h4, figcaption, summary")) return;
      var prev = host.previousSibling, next = host.nextSibling;
      var lead = "", trail = "";
      if (prev && prev.nodeType === 3 && /\S\s+$/.test(prev.nodeValue)) {
        prev.nodeValue = prev.nodeValue.replace(/\s+$/, "");
        lead = " ";
      }
      if (next && next.nodeType === 3) {
        var m = next.nodeValue.match(/^[,.;:!?)]*\s*/)[0];
        if (m && next.nodeValue.slice(m.length).trim()) {
          next.nodeValue = next.nodeValue.slice(m.length);
          trail = m.replace(/\s+$/, "") + (/\s/.test(m) ? " " : "");
        }
      }
      if (!lead && !trail) return;
      var wrap = document.createElement("span");
      shield(wrap);
      host.parentNode.insertBefore(wrap, host);
      if (lead) wrap.appendChild(document.createTextNode(lead));
      wrap.appendChild(host);
      if (trail) wrap.appendChild(document.createTextNode(trail));
    });
  }

  // After Google has put its translation into a span (it adds <font>
  // inside), put the right word back and shield the span from now on.
  // Google spaces out the punctuation next to an inline tag ("Nightscout
  // URL .", "( AAPS / OpenAPS )", "IOB , COB"). Only . , ( ) are tidied:
  // French puts a space before ; : ! ? on purpose.
  // Google also opens a quote before a marked word and never closes it
  // ("hängen Sie „ ?token=..."). Drop an opening mark left at the end of a
  // text run when the block has more openers than closers.
  var QUOTES = [["\u201E", "\u201C"], ["\u00AB", "\u00BB"], ["\u300C", "\u300D"], ["\u300E", "\u300F"]];
  function dropLoneQuotes(block) {
    var text = block.textContent;
    QUOTES.forEach(function (q) {
      var extra = text.split(q[0]).length - text.split(q[1]).length;
      if (extra <= 0) return;
      var w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
      var n, re = new RegExp("\\s*" + q[0] + "\\s*$");
      while (extra > 0 && (n = w.nextNode())) {
        if (re.test(n.nodeValue)) {
          n.nodeValue = n.nodeValue.replace(re, " ");
          extra--;
        }
      }
    });
  }

  // A space at the end of one piece of text and a comma or stop at the
  // start of the next ("Dexcom " + "、", "あり " + "、"): the rule
  // inside tidy only sees one piece at a time.
  function cjkPunctAcrossNodes(block) {
    var w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
    var prev = null, n;
    while ((n = w.nextNode())) {
      if (prev && /^\s*[、。，]/.test(n.nodeValue)) {
        n.nodeValue = n.nodeValue.replace(/^\s+/, "");
        prev.nodeValue = prev.nodeValue.replace(/\s+$/, "");
      }
      if (n.nodeValue.length) prev = n;
    }
  }

  function tidy(block) {
    dedupe(block);
    dropLoneQuotes(block);
    var w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = w.nextNode())) {
      var v = n.nodeValue;
      var t = v.replace(/^\s+(?=[.,)])/, "").replace(/(\S)\s+([.,)])(?=\s|$)/g, "$1$2")
               .replace(/\(\s+/g, "(")
               // "Garmin -Plugin": a compound joined to a name
               .replace(/^\s+-(?=[^\s\d-])/, "-");
      // "LoopFace Field : Glukose": a colon too, except in French.
      if (LANG !== "fr") t = t.replace(/^\s+:(?=\s)/, ":").replace(/(\S)\s+:(?=\s)/g, "$1:");
      // Chinese and Japanese take no space around their own commas and stops
      // ("IOB (AAPS) 、 COB" from a kept name next to Google's comma).
      if (LANG === "ja" || LANG === "zh-CN" || LANG === "zh-TW") {
        t = t.replace(/\s+(?=[、。，])/g, "").replace(/([、。，])\s+/g, "$1");
      }
      if (t !== v) n.nodeValue = t;
    }
    if (LANG === "ja" || LANG === "zh-CN" || LANG === "zh-TW") cjkPunctAcrossNodes(block);
    spaceNames(block);
  }

  // Hebrew (and at times others) come back with a name glued to the next
  // word ("Garminשלך"). Put a space between a name and a letter beside it,
  // in languages that use spaces.
  var NO_SPACES = ["ja", "zh-CN", "zh-TW", "th"];
  function textBeside(el, dir) {
    for (var n = el; n; n = n.parentNode) {
      var sib = n[dir];
      while (sib && sib.nodeType === 1 && sib.tagName === "FONT" && sib[dir === "previousSibling" ? "lastChild" : "firstChild"]) {
        sib = sib[dir === "previousSibling" ? "lastChild" : "firstChild"];
      }
      if (sib) return sib.nodeType === 3 ? sib.nodeValue : sib.textContent;
      if (n.parentNode === null || /^(P|LI|H1|H2|H3|H4|TD|DD|FIGCAPTION|DIV)$/.test(n.parentNode.tagName)) return "";
    }
    return "";
  }
  function spaceNames(block) {
    if (NO_SPACES.indexOf(LANG) >= 0) return;
    block.querySelectorAll("[data-k], [data-g]").forEach(function (el) {
      var t = el.textContent;
      if (!t.trim()) return;
      var before = textBeside(el, "previousSibling"), after = textBeside(el, "nextSibling");
      if (/^\S/.test(t) && /[\p{L}\p{N}]$/u.test(before)) t = " " + t;
      if (/\S$/.test(t) && /^[\p{L}\p{N}]/u.test(after)) t = t + " ";
      if (t !== el.textContent) el.textContent = t;
    });
  }

  var LANG = "en";
  // Japanese particles Google writes onto the end of a name it translated.
  var JA_PARTICLE = /\s*(?:では|には|とは|でも|にも|から|まで|より|が|は|を|も|で|に|と|へ|の|や)$/;
  // Korean particles, the same way ("온도가" becomes "Temperature가").
  var KO_PARTICLE = /\s*(?:에서|에게|까지|부터|으로|은|는|가|을|를|에|로|와|과)$/;
  // Not 이 or 도: many words end in them (온도, 강도, 높이).
  var TAIL_PUNCT = /[\s、。，,;；:：!！?？]*$/;

  //! The end of Google's text for a name that is not the name: punctuation,
  //! and in Japanese a particle before it. Spaces only, otherwise.
  function keptTail(got, word) {
    var punct = got.match(TAIL_PUNCT)[0];
    var rest = got.slice(0, got.length - punct.length);
    var particle = "";
    if (LANG === "ja" || LANG === "ko") {
      var m = rest.match(LANG === "ja" ? JA_PARTICLE : KO_PARTICLE);
      // Only a particle after the translated word, never the whole of it.
      if (m && rest.length - m[0].length < 1) m = null;
      if (m && word.slice(-m[0].trim().length) !== m[0].trim()) particle = m[0].trim();
    }
    // No space before CJK punctuation ("IOB (AAPS) 、").
    return particle + punct.replace(/\s+(?=[、。，])/g, "");
  }

  //! Google sometimes moves a name's closing bracket out of its span
  //! ("COB (AAPS" + ")"); the restored name has it, so drop the copy.
  function dropMovedBracket(el, got, word) {
    if (word.slice(-1) !== ")") return;
    var core = got.replace(TAIL_PUNCT, "");
    if (core.slice(-1) === ")") return;
    var next = el.nextSibling;
    while (next && next.nodeType === 1 && next.firstChild) next = next.firstChild;
    if (next && next.nodeType === 3 && /^\s*\)/.test(next.nodeValue)) {
      next.nodeValue = next.nodeValue.replace(/^\s*\)/, "");
    }
  }

  // Google has two ways of writing its translation into the page. The
  // older one wraps each piece in <font>; the newer one (translateHtml)
  // rewrites the text in place with no wrapper. For the newer one, a block
  // counts as translated once the page is marked translated and the block's
  // text is no longer the English recorded at load.
  function pageTranslated() {
    var c = document.documentElement.classList;
    return c.contains("translated-ltr") || c.contains("translated-rtl");
  }
  function rememberEnglish() {
    document.querySelectorAll(BLOCKS).forEach(function (b) { b.__txt = b.textContent; });
    document.querySelectorAll("[data-g], [data-k], [data-p]").forEach(function (el) {
      var b = blockOf(el);
      if (b && b.__txt === undefined) b.__txt = b.textContent;
    });
  }
  function translatedBlock(b) {
    if (b.querySelector("font")) return true;
    return pageTranslated() && b.__txt !== undefined && b.textContent !== b.__txt;
  }
  function translatedSpan(el) {
    if (el.querySelector("font")) return true;
    var b = blockOf(el);
    // With <font> elsewhere in the block, this span's turn has not come yet.
    if (!b || b.querySelector("font")) return false;
    return translatedBlock(b);
  }

  function fix() {
    if (LANG === "en") return;
    var blocks = [];
    document.querySelectorAll("[data-g], [data-k], [data-p]").forEach(function (el) {
      if (el.classList.contains("notranslate")) return;
      if (!translatedSpan(el)) return;
      // A span Google could not place in its sentence comes back empty
      // (it put the word elsewhere); filling it would say the name twice.
      var got = el.textContent;
      if (got.trim()) {
        // Keep the spaces Google put around the word, and what it put at its
        // end that belongs to the sentence: punctuation, and in Japanese a
        // particle ("温度が" becomes "Temperatureが", not "Temperature").
        var word = wordFor(el, LANG);
        // Google kept the name and only added to it (Chinese often adds an
        // explanation, "IOB（胰岛素" + "分泌量）"): leave its text.
        // Google sometimes pours the next sentence into the name's span;
        // replacing it would lose that sentence, so leave its text.
        var stuffed = /[.!?]\s+\S|[。！？]\s*\S/.test(got.trim());
        if (got.indexOf(word) < 0 && !stuffed) {
          // An opening bracket Google put before the name ("(VO2 Max" + ")").
          var lead = got.match(/^\s*(?:[(（]\s*)?/)[0];
          if (word.charAt(0) === "(") lead = lead.replace(/[(（]\s*$/, "");
          el.textContent = lead + word + keptTail(got, word);
          dropMovedBracket(el, got, word);
        }
      }
      shield(el);
      var block = blockOf(el);
      if (blocks.indexOf(block) < 0) blocks.push(block);
    });
    // Every translated block, not only those with a name: Google spaces out
    // punctuation next to any bold or link. Once a block holds Google's
    // <font>, its translation is in; tidy it once.
    document.querySelectorAll(BLOCKS).forEach(function (b) {
      if (b.__tidied || !translatedBlock(b)) return;
      b.__tidied = true;
      if (blocks.indexOf(b) < 0) blocks.push(b);
    });
    blocks.forEach(tidy);
    // Google slips zero-width spaces into names in the text it translates
    // for alt text and labels ("LoopF\u200b\u200bace").
    document.querySelectorAll("[alt], [aria-label], [title]").forEach(function (el) {
      ["alt", "aria-label", "title"].forEach(function (a) {
        var v = el.getAttribute(a);
        if (v && /[\u200B-\u200D\uFEFF]/.test(v)) el.setAttribute(a, v.replace(/[\u200B-\u200D\uFEFF]/g, ""));
      });
    });
  }

  var pending = 0;
  document.addEventListener("DOMContentLoaded", function () {
    LANG = siteLang();
    // English is never translated: leave the page exactly as written.
    if (LANG === "en") return;
    buildPattern(LANG);
    mark();
    keepSpaces();
    rememberEnglish();
    new MutationObserver(function () {
      if (pending) return;
      pending = setTimeout(function () {
        pending = 0;
        fix();
      }, 60);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
})();
