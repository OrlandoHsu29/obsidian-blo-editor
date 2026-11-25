import styled from "@emotion/styled"

export const $Paragraph = styled("p")`
  padding: 0;
  margin: 0;
  &:first-of-type {
    margin-top: 0;
  }

  transition: background-color 200ms, margin-top 200ms, padding-top 200ms,
    margin-bottom 200ms, padding-bottom 200ms, font-size 200ms;

  &:not(.--collapsible)&.--empty {
    min-height: 1em;
  }

  &.--collapsible&.--empty {
    font-size: 0.25em; /* font-size is collapsed to 1/4 of regular em */
    margin: -0.4em 0;
    padding: 0.1em 0; /* this is kind of eye-balling it */
    border-radius: 1em;
  }
  &.--collapsible&.--empty&.--selected {
    font-size: 1em;
    padding: 0;
    margin: 0;
    border-radius: 8px;
  }
`
