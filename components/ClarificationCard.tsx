"use client";

import { useState, type FormEvent } from "react";
import type { ClarificationRequest } from "@/lib/types";

export type ClarificationCardProps = {
  clarification: ClarificationRequest;
  disabled?: boolean;
  onSelectOption: (answer: string) => void;
};

export function ClarificationCard({
  clarification,
  disabled = false,
  onSelectOption,
}: ClarificationCardProps) {
  const [selected, setSelected] = useState("");
  const [freeText, setFreeText] = useState("");

  function handleOptionClick(option: string) {
    if (disabled) return;
    setSelected(option);
    onSelectOption(option);
  }

  function handleFreeSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = freeText.trim();
    if (!trimmed || disabled) return;
    setSelected(trimmed);
    setFreeText("");
    onSelectOption(trimmed);
  }

  return (
    <div className="clarify-card">
      <div className="clarify-card__head">
        <p className="clarify-card__question">{clarification.question}</p>
        {clarification.context ? (
          <p className="clarify-card__context">{clarification.context}</p>
        ) : null}
      </div>

      {clarification.options.length > 0 ? (
        <div className="clarify-card__options">
          {clarification.options.map((option) => (
            <button
              key={option}
              type="button"
              className={`clarify-option${selected === option ? " is-selected" : ""}`}
              disabled={disabled}
              onClick={() => handleOptionClick(option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}

      {clarification.allowFreeText ? (
        <form className="clarify-card__free" onSubmit={handleFreeSubmit}>
          <input
            type="text"
            placeholder="직접 입력"
            value={freeText}
            onChange={(event) => setFreeText(event.target.value)}
            disabled={disabled}
            aria-label="추가 조건 직접 입력"
          />
          <button
            type="submit"
            className="btn"
            disabled={disabled || !freeText.trim()}
          >
            보내기
          </button>
        </form>
      ) : null}
    </div>
  );
}
