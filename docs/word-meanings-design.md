# Word meanings in context

## Purpose

The lookup showed the first two dictionary senses of a word. In 可是闻起来很香 it explained 闻 as "to hear; news". Most words have several senses, and pinyin does not tell them apart.

## Decisions

- Every word in a library reading stores its meaning in that sentence: a short English meaning and, when one fits, the exact dictionary sense. Word details highlight that sense among the others.
- Set phrases and verb patterns such as 闻起来 store their own meaning. The lookup shows it below the word.
- Two agents from different model families choose separately. A further agent settles words they disagree on and checks every phrase. Code checks that no word is missing and that each sense is in the dictionary.
- Lookups need no model and no network.
- Text without stored meanings, such as readings generated in the app, shows the first dictionary senses labelled "Common meanings".
- Reordering the dictionary was rejected because the same word needs different senses in different sentences. Asking a model at lookup time was rejected because it is slow and unchecked.

## Format

A word is `[hanzi, pinyin, meaning, sense]`. The sense is left out when no dictionary sense fits. A sentence can have `phrases`, a list of `[hanzi, meaning]`. A phrase is a run of two or more neighbouring words.
