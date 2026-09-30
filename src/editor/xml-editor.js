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
    ...(showXsltHelp ? [xsltElementTooltip] : []),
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
