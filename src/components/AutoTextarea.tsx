"use client";
// A message box that grows with what you type (up to a few lines, then it scrolls). Enter sends on a computer;
// Shift+Enter makes a new line. On a phone Enter is a new line and the Send button sends.
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string };

const AutoTextarea = forwardRef<HTMLTextAreaElement, Props>(function AutoTextarea({ value, onKeyDown, ...rest }, ref) {
  const el = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => el.current as HTMLTextAreaElement);
  useLayoutEffect(() => {
    const t = el.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`; // the CSS max-height caps it
  }, [value]);
  return (
    <textarea
      {...rest}
      ref={el}
      rows={1}
      value={value}
      className="autotext"
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
      }}
    />
  );
});
export default AutoTextarea;
