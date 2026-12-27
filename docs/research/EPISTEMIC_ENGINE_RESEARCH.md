# Epistemic Engine research

**Status: reviewed on 2026-12-26.** Proposal, not implemented. The audit, measurements and storage rules are in the [architecture document](../architecture/NARRATIVE_INTELLIGENCE.md).

**Goal:** track what each character knows, believes or suspects, and how they came to it, so that a secret stays secret until the story reveals it.

**What is not promised:** isolation. When one model writes several characters, it has read everything in its prompt. The app can reduce what it sends and say clearly what each character lacks. It cannot guarantee what the model does with the rest.

## 1. What exists

| Mechanism | What it does | Gap |
| --- | --- | --- |
| `knows` on each fact | `*` or a list of names | No time, source or manner. Cannot express a false or outdated belief |
| Note in the prompt | Adds "(known by: …)" and tells the model that others do not know it | An instruction, not a limit |
| Fact extraction | Asks who knows a secret and says that whoever was present knows it | Presence is treated as knowledge |
| Owner edits | The owner can correct who knows a fact | Good, keep |
| Bundled preset | Has a "Knowledge Boundaries" module, on by default, and rules inside T02 and T13 | Also an instruction |
| `retrieve(actor)` on version 1 evidence | Filters by audience | Used only with the demo actor |
| Shadow pilot | Marks character knowledge as `unverified` | Honest, but holds no knowledge model |

**Failed open until 2026-12-27** (now *not stated*): if the AI leaves "who knows it" empty, the code recorded *everybody*. Checked by running `readFactsReply`.

**Real case.** In the [phone test](../evidence/phone-long-story/2026-12-24.md) the facts correctly listed the two people who knew a secret sentence, and the ferryman never said it. But he did mention "your lower door", which he should not have known about. The record was right and the hint still leaked.

## 2. What research says

| Source | Finding used here | Caution |
| --- | --- | --- |
| [The Curse of Knowledge in Role-Playing Language Models](https://arxiv.org/abs/2610.17327) (2026) | In 480 scenes, characters leaked hidden content far above chance, even when the model could say what the character perceived. Thinking rarely helped. Giving the model only what the character observes stopped the leak | Single-author preprint. Only the abstract was read |
| [The Misleading Success of Simulating Social Interactions](https://arxiv.org/abs/2403.05020) (EMNLP 2024) | One model playing everyone does better than separate agents with unequal information, so omniscient results mislead | Abstract only. About social goals, not fiction |
| [TimeChara](https://arxiv.org/abs/2405.18027) (ACL 2024 Findings) | Strong models still show knowledge from the wrong point of a story | Known fiction, so training data plays a part |
| [FANToM](https://arxiv.org/abs/2310.15421) (EMNLP 2023) | Tracking who missed part of a conversation is hard for models | Question answering, not writing |
| [Talk of the Town](https://ojs.aaai.org/index.php/AIIDE/article/download/5232/5088/8330) | Characters who observe, tell, misremember and lie can be modeled as knowledge passed between them | A simulation without language models. Search excerpts only |

**Conclusion:** withholding is the strong tool and instructions are the weak one. The design should withhold where generation is individual, and be honest where it is not.

## 3. Model (proposal)

A fact stays the proposition. Knowledge is a separate relation between a character and a **version** of that fact.

| Field | Values |
| --- | --- |
| Who | Entity ID |
| Fact | Fact ID, and the message of the version they learned |
| Stance | `knows`, `believes`, `suspects`, `unaware` |
| How | `witnessed`, `told`, `read`, `inferred`, `background`, `owner` |
| From | Who told them, if anyone |
| Holds | Their own version of the text, only when it differs |
| Source | The message where it happened |

Several requested states then need no storage, because they can be worked out:

| State | How it is found |
| --- | --- |
| Outdated | The fact changed after the version this character learned |
| False belief | `holds` differs from the current fact |
| True belief | `believes` or `suspects` with a text that matches the current fact |
| Not recorded | No relation exists. **Different from `unaware`**, which needs evidence |

"True" always means *according to the recorded story*. That record can be wrong, and the owner can correct it.

### How knowledge is gained

- **Witnessed:** the character perceived it. Being listed in T01 `Present` only makes this *possible*; it is not proof. A closed door or a whisper is enough to break it, and real replies list people who are only seen from afar.
- **Told:** creates a relation for the listener with what was *said*. If the speaker lied, `holds` keeps the lie, and the speaker's own knowledge does not change.
- **Inferred:** at most `suspects`, unless the story confirms it.
- **Background:** comes from a card or from the owner. A lorebook entry gives nobody knowledge by itself.

Nobody learns something just because the narrator said it. Forgetting is recorded only when the story shows it, never by the passing of time.

### Player and narrator

- A chat can change persona. Knowledge belongs to each persona, never to "the user".
- A message the owner hid or removed teaches nobody anything, as if it had not been told.
- The persona's knowledge is recorded like anyone else's. **The player may know more than the persona**, and the app never corrects what the player writes.
- The narrator is not a character. Facts known only to the narrator have no holder, a state that `knows` cannot express today.

## 4. Evolving `knows`

| Option | Advantages | Limits | Verdict |
| --- | --- | --- | --- |
| Keep only `knows` | No work | None of the requested states | Rejected |
| Add fields to version 3 facts | One record | Installed apps refuse to open the data (checked) | Rejected |
| **Version 4 knowledge records that refer to facts** | Compatible, layered, optional | A relation can point to a fact that no longer applies, and is then ignored | **Recommended** |
| A separate knowledge database | Clean separation | Duplicates lineage, backup and deletion | Rejected |

**The history already holds more than it shows.** Each change of a fact stores its `knows` at that message. Replaying the changes tells when each name first appeared. Shadow Mode can show this for existing chats with no request and no new storage.

| Today | Read as |
| --- | --- |
| `*` | Public, or simply not stated. The two cannot be told apart in old records |
| Name in the list | `knows`, since the message where the name appeared, manner unknown |
| Name not in the list | Not recorded, never `unaware` |

## 5. Two kinds of generation

| | One character writes (group chat) | One model writes everybody (normal chat) |
| --- | --- | --- |
| Facts the speaker is not recorded as knowing | **Can be left out** | Needed by the narrator, sent with a note |
| T02 private thoughts of other characters | **Can be left out** of this prompt | Written by the same model |
| Summaries and old passages | Shared text, may contain secrets | Same |
| Recent messages | Sent whole, including scenes the speaker missed | Same |
| Lorebooks and the scenario | No audience today | Same |
| What can be said | "Reduced exposure" | "Guided, not isolated" |

### Options for normal chats

| Option | Extra requests | Judgment |
| --- | --- | --- |
| Notes by character, as today but more precise | None | Base |
| Leave out secrets that nobody in the scene knows | None | **Hypothesis worth testing.** Prevents hints like the "lower door", but the narrator may lose foreshadowing. Owner's choice |
| Tell the model that a secret exists without its content | None | Risky: may invite the model to invent one |
| One request per NPC, then a narrator | Several per reply | Rejected as a default. Possible later on demand |
| Check the reply afterwards for leaks | One per reply with AI, none with word matching | Word matching for measurement only. Never edits a reply |

### Leaving something out has a cost

If the record is wrong, a character forgets something they know, which the player notices at once. Therefore:

- leave out only facts with a stated list of names, never those not recorded;
- the owner can always mark someone as knowing a fact;
- the Inspector lists what was left out and why;
- a summary may still mention the secret, and the screen must say so.

## 6. Rejected alternatives

- **Probabilities for beliefs:** false precision, and nobody can check them.
- **Formal logic of nested beliefs** ("A knows that B knows"): high cost. Only the first level is proposed. A case that matters can be written as a fact of its own.
- **Automatic knowledge from presence:** turns every hidden act into common knowledge.
- **Cutting recent messages by presence:** breaks the conversation, and presence is not reliable enough.

## 7. Risks

| Risk | Response |
| --- | --- |
| The AI's list of who knows is wrong | Shadow first, measure it, owner corrects |
| Aliases split one person in two | Depends on the [Entity Registry](WORLD_ENGINE_RESEARCH.md#entity-resolution) |
| Owners believe that secrets are safe | Never use the words "isolated" or "private" in the interface for this |
| Longer extraction harms the summary | Compare both, separate them if needed |
| Models of different strength behave differently | Report results per model, never one average |

## 8. Dependencies

Facts and automatic memory, the Entity Registry for names, the group chat speaker and the orchestrator move. Without automatic memory there are almost no facts, so this engine has little to work with, and the interface should say that.

## 9. Acceptance criteria

Initial targets, to be adjusted after the first baseline:

| Measure | Target |
| --- | --- |
| Facts with a stated list of names sent to a group speaker who is not on it | 0, once filtering is on |
| Facts wrongly withheld from someone who knows them | At most 2% in the test stories |
| Relations whose source message supports them | At least 95% of those shown as confirmed |
| `unaware` recorded without evidence | 0 |
| Leak rate in replies, compared with the same story without the secret | Lower than today's, per model |
| False beliefs shown as canon | 0 |

The comparison with a **twin story**, equal except for the hidden fact, separates a leak from a lucky guess. The idea comes from the 2026 preprint above.

## 10. Questions for the owner

1. **Empty "who knows it":** treat it as *not stated* instead of *everybody*? This would change a current behavior, so it needs its own small, separate change. *Recommended: yes.*
2. **First use in prompts:** group chats, with facts left out for those who do not know them? *Recommended: yes, opt-in, after Shadow Mode shows that the lists are reliable.*
3. **Private thoughts (T02) of other characters:** leave them out in group chats? *Recommended: yes, with the same switch.*
4. **Secrets unknown to everybody in the scene, in normal chats:** try leaving them out? *Recommended: as an experiment only.*
