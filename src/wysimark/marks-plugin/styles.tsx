import styled from "@emotion/styled"

export const $MarksSpan = styled("span")`
  &.--bold {
    font-weight: bold;
  }
  &.--italic {
    font-style: italic;
  }
  &.--underline {
    border-bottom: 1.5px solid currentColor;
    padding-bottom: 1px;
  }
  &.--strike {
    text-decoration: line-through;
  }
  &.--highlight {
    background-color: var(--text-highlight-bg, rgba(255, 208, 0, 0.4));
  }
`
