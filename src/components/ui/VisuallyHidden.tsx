import type { ElementType, ReactNode } from "react";

type VisuallyHiddenProps = {
  children: ReactNode;
  /** Element, standardmäßig `span`. */
  as?: ElementType;
  id?: string;
};

/** Text nur für Screenreader – optisch ausgeblendet, aber vorgelesen. */
export function VisuallyHidden({ children, as: Tag = "span", id }: VisuallyHiddenProps) {
  return (
    <Tag id={id} className="sr-only">
      {children}
    </Tag>
  );
}
