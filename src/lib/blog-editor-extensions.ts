import { TextStyle } from "@tiptap/extension-text-style";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";

export const BlogTextStyle = TextStyle.extend({
  addAttributes() {
    const renderStyle = (property: string) => (value: string | null) =>
      value ? { style: `${property}: ${value}` } : {};
    const parseStyle = (property: string) => (element: HTMLElement) =>
      element.style.getPropertyValue(property) || null;

    return {
      ...this.parent?.(),
      fontStyle: {
        default: null,
        parseHTML: parseStyle("font-style"),
        renderHTML: (attributes) => renderStyle("font-style")(attributes.fontStyle),
      },
      fontWeight: {
        default: null,
        parseHTML: parseStyle("font-weight"),
        renderHTML: (attributes) => renderStyle("font-weight")(attributes.fontWeight),
      },
      textDecoration: {
        default: null,
        parseHTML: parseStyle("text-decoration"),
        renderHTML: (attributes) => renderStyle("text-decoration")(attributes.textDecoration),
      },
    };
  },
});

const tableStyleAttribute = {
  default: null,
  parseHTML: (element: HTMLElement) => element.getAttribute("style"),
  renderHTML: (attributes: { style?: string | null }) =>
    attributes.style ? { style: attributes.style } : {},
};

export const BlogTable = Table.extend({
  addAttributes() {
    return { ...this.parent?.(), style: tableStyleAttribute };
  },
});

export const BlogTableRow = TableRow.extend({
  addAttributes() {
    return { ...this.parent?.(), style: tableStyleAttribute };
  },
});

export const BlogTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), style: tableStyleAttribute };
  },
});

export const BlogTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), style: tableStyleAttribute };
  },
});
