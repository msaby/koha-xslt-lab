import { EditorState } from "@codemirror/state";
import { EditorView, drawSelection, dropCursor, highlightActiveLineGutter, highlightSpecialChars, hoverTooltip, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { xml, xmlLanguage } from "@codemirror/lang-xml";
import { highlightTree, tags } from "@lezer/highlight";

const xmlHighlighting = HighlightStyle.define([
  { tag: tags.tagName, class: "syntax-tag" },
  { tag: tags.attributeName, class: "syntax-attribute" },
  { tag: tags.attributeValue, class: "syntax-value" },
  { tag: tags.comment, class: "syntax-comment" },
  { tag: [tags.processingInstruction, tags.meta], class: "syntax-meta" },
  { tag: [tags.angleBracket, tags.punctuation], class: "syntax-punctuation" },
  { tag: tags.character, class: "syntax-entity" },
]);

// https://developer.mozilla.org/fr/docs/Web/XML/XSLT/Reference/Element
// The 35 XSLT elements listed in the MDN element reference.
const xsltElementHelp = {
  "apply-imports": "Applique un modèle importé au nœud courant.",
  "apply-templates": "Applique les modèles aux nœuds sélectionnés.",
  "attribute": "Crée un attribut dans le résultat.",
  "attribute-set": "Définit un ensemble d’attributs réutilisable.",
  "call-template": "Appelle un modèle nommé.",
  "choose": "Choisit entre plusieurs branches conditionnelles.",
  "comment": "Crée un commentaire dans le résultat.",
  "copy": "Copie le nœud courant sans ses enfants.",
  "copy-of": "Copie les nœuds sélectionnés dans le résultat.",
  "decimal-format": "Définit les symboles du formatage des nombres.",
  "element": "Crée un élément dans le résultat.",
  "fallback": "Définit un traitement de repli pour une extension.",
  "for-each": "Parcourt les nœuds sélectionnés.",
  "if": "Exécute un contenu si une condition est vraie.",
  "import": "Importe une feuille avec une priorité inférieure.",
  "include": "Inclut une feuille avec la même priorité.",
  "key": "Définit une clé pour retrouver des nœuds.",
  "message": "Produit un message de diagnostic.",
  "namespace-alias": "Associe des espaces de noms pour générer une feuille XSLT.",
  "number": "Produit un numéro formaté.",
  "otherwise": "Définit le cas par défaut d’un choix.",
  "output": "Définit le format de sortie de la transformation.",
  "param": "Déclare un paramètre.",
  "preserve-space": "Préserve les espaces des éléments source indiqués.",
  "processing-instruction": "Crée une instruction de traitement.",
  "sort": "Trie les nœuds sélectionnés.",
  "strip-space": "Supprime les nœuds de texte ne contenant que des espaces.",
  "stylesheet": "Contient la feuille de style XSLT.",
  "template": "Définit un modèle nommé ou associé à des nœuds.",
  "text": "Écrit du texte dans le résultat.",
  "transform": "Contient la feuille de style XSLT, comme stylesheet.",
  "value-of": "Écrit la valeur d’une expression XPath.",
  "variable": "Déclare une variable XSLT.",
  "when": "Définit une branche conditionnelle d’un choix.",
  "with-param": "Transmet un paramètre à un modèle.",
};

const xsltElementTooltip = hoverTooltip((view, pos) => {
  const node = syntaxTree(view.state).resolveInner(pos, -1);
  if (node.name !== "TagName") return null;
  const elementName = view.state.doc.sliceString(node.from, node.to);
  if (!elementName.startsWith("xsl:")) return null;
  const name = elementName.slice(4);
  if (!Object.hasOwn(xsltElementHelp, name)) return null;
  return {
    pos: node.from,
    end: node.to,
    create() {
      const dom = document.createElement("div");
      dom.className = "xslt-help-tooltip";
      const description = document.createElement("span");
      description.textContent = xsltElementHelp[name];
      const link = document.createElement("a");
      link.href = `https://developer.mozilla.org/fr/docs/Web/XML/XSLT/Reference/Element/${name}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `Documentation ${elementName}`;
      dom.append(description, link);
      return { dom };
    },
  };
});

// https://developer.mozilla.org/fr/docs/Web/XML/XPath/Reference/Functions
const xpathFunctionHelp = {
  "boolean": "Convertit une valeur en booléen.",
  "ceiling": "Arrondit un nombre à l’entier supérieur.",
  "concat": "Assemble plusieurs chaînes de caractères.",
  "contains": "Vérifie si une chaîne en contient une autre.",
  "count": "Compte les nœuds d’un ensemble.",
  "current": "Renvoie le nœud courant du traitement XSLT.",
  "document": "Charge un document XML par son URI.",
  "element-available": "Vérifie si un élément d’extension est disponible.",
  "false": "Renvoie la valeur booléenne faux.",
  "floor": "Arrondit un nombre à l’entier inférieur.",
  "format-number": "Formate un nombre selon un motif.",
  "function-available": "Vérifie si une fonction est disponible.",
  "generate-id": "Produit un identifiant pour un nœud.",
  "id": "Recherche les nœuds portant des identifiants donnés.",
  "key": "Recherche des nœuds au moyen d’une clé XSLT.",
  "lang": "Vérifie la langue d’un nœud.",
  "last": "Renvoie la taille du contexte courant.",
  "local-name": "Renvoie le nom local d’un nœud.",
  "name": "Renvoie le nom qualifié d’un nœud.",
  "namespace-uri": "Renvoie l’URI de l’espace de noms d’un nœud.",
  "normalize-space": "Réduit les espaces et retire ceux aux extrémités.",
  "not": "Inverse une valeur booléenne.",
  "number": "Convertit une valeur en nombre.",
  "position": "Renvoie la position dans le contexte courant.",
  "round": "Arrondit un nombre à l’entier le plus proche.",
  "starts-with": "Vérifie si une chaîne commence par une autre.",
  "string": "Convertit une valeur en chaîne de caractères.",
  "string-length": "Compte les caractères d’une chaîne.",
  "substring": "Extrait une partie d’une chaîne.",
  "substring-after": "Renvoie la partie après une sous-chaîne.",
  "substring-before": "Renvoie la partie avant une sous-chaîne.",
  "sum": "Additionne les valeurs numériques de nœuds.",
  "system-property": "Renvoie une propriété du processeur XSLT.",
  "translate": "Remplace des caractères dans une chaîne.",
  "true": "Renvoie la valeur booléenne vrai.",
  "unparsed-entity-url": "Renvoie l’URI d’une entité non analysée.",
};

const xpathAttributes = new Set(["select", "test", "match", "use", "count", "from", "value"]);

function attributeValueRange(node, doc) {
  const raw = doc.sliceString(node.from, node.to);
  const quoted = (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"));
  return { from: node.from + (quoted ? 1 : 0), to: node.to - (quoted ? 1 : 0) };
}

function avtExpressionAt(value, offset) {
  let start = -1;
  let quote = null;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (start < 0) {
      if ((char === "{" || char === "}") && value[i + 1] === char) { i++; continue; }
      if (char === "{") start = i + 1;
    } else if (quote) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "}") {
      if (offset >= start && offset < i) return { from: start, to: i };
      start = -1;
    }
  }
  return null;
}

function xpathFunctionAt(expression, offset) {
  let quote = null;
  for (let i = 0; i < expression.length;) {
    const char = expression[i];
    const entity = expression.slice(i).match(/^&(?:quot|apos|#34|#39|#x22|#x27);/i)?.[0];
    const delimiter = entity ? (/quot|34|22/i.test(entity) ? '"' : "'") : char;
    if (quote) {
      if (delimiter === quote) quote = null;
      i += entity?.length || 1;
      continue;
    }
    if (delimiter === "'" || delimiter === '"') {
      quote = delimiter;
      i += entity?.length || 1;
      continue;
    }
    if (/[A-Za-z_]/.test(char) && (i === 0 || !/[\w.:-]/.test(expression[i - 1]))) {
      let end = i + 1;
      while (end < expression.length && /[\w.-]/.test(expression[end])) end++;
      const name = expression.slice(i, end);
      let next = end;
      while (next < expression.length && /\s/.test(expression[next])) next++;
      if (offset >= i && offset < end && expression[next] === '(' && Object.hasOwn(xpathFunctionHelp, name)) {
        return { name, from: i, to: end };
      }
      i = end;
      continue;
    }
    i++;
  }
  return null;
}

const xpathFunctionTooltip = hoverTooltip((view, pos) => {
  const node = syntaxTree(view.state).resolveInner(pos, -1);
  if (node.name !== "AttributeValue") return null;
  const attribute = node.parent;
  const attributeName = attribute?.getChild("AttributeName");
  const tagName = attribute?.parent?.getChild("TagName");
  if (!attributeName || !tagName) return null;
  const doc = view.state.doc;
  const attributeText = doc.sliceString(attributeName.from, attributeName.to);
  const tagText = doc.sliceString(tagName.from, tagName.to);
  const { from, to } = attributeValueRange(node, doc);
  if (pos < from || pos >= to) return null;
  const value = doc.sliceString(from, to);
  const offset = pos - from;
  const wholeExpression = tagText.startsWith("xsl:") && xpathAttributes.has(attributeText);
  const range = wholeExpression ? { from: 0, to: value.length } : avtExpressionAt(value, offset);
  if (!range) return null;
  const hit = xpathFunctionAt(value.slice(range.from, range.to), offset - range.from);
  if (!hit) return null;
  const start = from + range.from + hit.from;
  return {
    pos: start,
    end: from + range.from + hit.to,
    create() {
      const dom = document.createElement("div");
      dom.className = "xslt-help-tooltip";
      const description = document.createElement("span");
      description.textContent = xpathFunctionHelp[hit.name];
      const link = document.createElement("a");
      link.href = `https://developer.mozilla.org/fr/docs/Web/XML/XPath/Reference/Functions/${hit.name}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `Documentation ${hit.name}()`;
      dom.append(description, link);
      return { dom };
    },
  };
});

// Highlight serialized output without parsing it as executable HTML or changing its text.
export function renderXmlOutput(element, source) {
  const document = element.ownerDocument;
  const fragment = document.createDocumentFragment();
  let position = 0;
  highlightTree(xmlLanguage.parser.parse(source), xmlHighlighting, (from, to, classes) => {
    if (from > position) fragment.append(document.createTextNode(source.slice(position, from)));
    const span = document.createElement("span");
    span.className = classes;
    span.textContent = source.slice(from, to);
    fragment.append(span);
    position = to;
  });
  if (position < source.length) fragment.append(document.createTextNode(source.slice(position)));
  element.replaceChildren(fragment);
}

// A small value-based interface keeps loading and validation independent of CodeMirror.
export function createXmlEditor(selector, label, onTransform, onChange = () => {}, showXsltHelp = false) {
  const extensions = [
    lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(),
    history(), drawSelection(), dropCursor(),
    xml({ autoCloseTags: false }),
    indentOnInput(), indentUnit.of("  "), bracketMatching(),
    syntaxHighlighting(xmlHighlighting), EditorView.lineWrapping,
    EditorView.updateListener.of(update => { if (update.docChanged) queueMicrotask(onChange); }),
    EditorState.tabSize.of(2),
    EditorView.contentAttributes.of({
      "aria-label": label,
      "aria-multiline": "true",
      spellcheck: "false",
      autocorrect: "off",
      autocapitalize: "off",
    }),
    keymap.of([
      { key: "Mod-Enter", run: () => { onTransform(); return true; } },
      ...defaultKeymap, ...historyKeymap,
    ]),
    ...(showXsltHelp ? [xsltElementTooltip, xpathFunctionTooltip] : []),
  ];
  const view = new EditorView({
    parent: document.querySelector(selector),
    state: EditorState.create({ doc: "", extensions }),
  });
  return {
    get value() { return view.state.doc.toString(); },
    set value(text) {
      // A loaded file starts a fresh undo history; typing and pasting keep normal undo.
      view.setState(EditorState.create({ doc: text, extensions }));
      onChange();
    },
    focus() { view.focus(); },
    selectRange(from, to) {
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
    },
  };
}
