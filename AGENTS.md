# Project guidelines

LuluDu is a public project and should feel finished on phones and computers. Apply these rules to new and edited work across the repository.

## App interface

- Use the color, type and size values at the top of public/style.css. The green of Lulu's book is the only accent. It marks the open screen, a selection and the main action. Every color has a light and a dark value, and text needs a contrast of at least 4.5 to 1. Provide a non-color cue for important states.
- Set Chinese to read in Song type and everything else in system type. Mark Chinese text with `lang="zh-CN"`.
- Use straightforward layouts in task order. Separate list rows with lines, not boxes. Use shadows only for panels above the page. Omit decorative badges, icons, borders and animations.
- Use semibold for headings, the open screen and the main action, and regular weight elsewhere.
- Controls are at least 44 pixels in each direction. Check new screens at 320 pixels wide, in landscape and in both color schemes.
- Lulu follows the Often, Sometimes and Never setting. Keep her out of text being read, the player, dialogs and navigation.
- Use short, literal labels and messages. Include explanations only when users need them to take the next step, understand a result, or understand consequences such as data loss. Omit taglines, rhetorical questions, promotional language, filler, and motivational copy. Keep errors, accessibility labels, and relevant status messages.

- Page view is the exception. It follows the typography of printed Chinese articles and shows nothing that marks it as study material until the reader selects a word or opens the menu.

## Code and documentation

- Use direct names, simple control flow and existing patterns. Add abstractions, dependencies, comments, and formatting only when they make the code easier to understand, verify, or maintain.
- Write code that a learner can trace from the entry point to the result. Use explicit steps and descriptive names when they help. Keep comments short and explain the reason for a decision or a rule the code depends on.
- Run the relevant tests as each group of changes is made. Cover specific regressions when behavior changes.
- In documentation, state what readers need to know or do. Use plain headings and concise instructions. Use emphasis, callouts, tables, and examples when they clarify technical, instructional, or scientific details.
