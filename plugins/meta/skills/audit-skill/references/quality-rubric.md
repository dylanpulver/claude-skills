# Skill Quality Rubric

Reference document for the Skill Auditor. Each dimension is scored A through D.

---

## Dimension 1: Trigger Crispness

How precisely does the skill's `description` field control when it activates?

| Score | Criteria |
|---|---|
| **A** | Description triggers ONLY for its intended use case. Uses specific verbs and domain nouns. No false positives expected. Includes negative boundaries ("Do NOT use when...") where needed. |
| **B** | Triggers correctly 90%+ of the time. Minor edge case overlaps possible but unlikely in practice. |
| **C** | Triggers too broadly (activates on tangentially related queries) or too narrowly (misses valid use cases). Needs refinement. |
| **D** | Description is vague enough to trigger for unrelated queries, or so generic it competes with multiple other skills. |

**Checks:**
- Does the description start with a specific action verb?
- Are domain-specific nouns present (not just generic "code" or "help")?
- Would a different skill also match this description for the same query?
- Is the description under 200 characters? (Longer descriptions waste metadata tokens)
- Are there explicit negative triggers where the skill borders another skill's territory?

---

## Dimension 2: Scope Discipline

Does the skill do one thing well, or try to do too many things?

| Score | Criteria |
|---|---|
| **A** | Single responsibility. Every instruction in the body serves one coherent purpose. |
| **B** | Mostly focused, with 1-2 minor scope extensions that are natural complements to the core task. |
| **C** | Handles 3+ distinct tasks that could reasonably be separate skills. Should be split or reorganized. |
| **D** | Kitchen sink — unclear boundaries. Attempts to cover an entire domain rather than a specific workflow. |

**Checks:**
- Count the distinct "tasks" or "workflows" the skill handles
- Could any section be extracted as its own skill without losing coherence?
- Does the skill duplicate capability that exists in another skill?
- Is the skill a router pretending to be a leaf? (Routes to different behaviors based on input without declaring `role: router`)

---

## Dimension 3: Description Quality

Is the `description` field in the frontmatter well-crafted for model routing?

| Score | Criteria |
|---|---|
| **A** | First sentence is a clear action statement. Concise, specific, complete. A model can decide in one pass whether this skill is relevant. |
| **B** | Clear intent but could be tighter. Maybe slightly too long or missing a key trigger phrase. |
| **C** | Ambiguous, too long (>250 chars), or missing key context that would help the model route correctly. |
| **D** | Missing, misleading, contradictory, or so generic it provides no routing signal. |

**Checks:**
- Does it start with an imperative verb or "Use when..."?
- Does it mention the specific domain, tool, or system?
- Is it under 200 characters? (Ideal: 80-150 chars)
- Would you know from the description alone what this skill does without reading the body?

---

## Dimension 4: Instruction Clarity

Can an LLM follow the skill's body instructions without interpretation or guesswork?

| Score | Criteria |
|---|---|
| **A** | Step-by-step, unambiguous. Decision points are explicit ("if X then Y, else Z"). Tool names and commands are exact. An LLM can execute without interpretation. |
| **B** | Clear overall flow, but minor ambiguity in edge cases or missing detail in one area. |
| **C** | Requires significant interpretation. Missing steps, unclear ordering, or contradictory instructions. |
| **D** | Contradictory, incomplete, or so vague the LLM would largely ignore the skill and improvise. |

**Checks:**
- Are workflow steps numbered or clearly ordered?
- Are decision points explicit with conditions and branches?
- Are tool names exact (e.g., `Glob` not "search for files")?
- Are output formats specified concretely (template provided)?
- Could a different LLM instance follow these instructions and produce the same result?

---

## Dimension 5: Tool Permissions

Are `allowed-tools` specified and minimal?

| Score | Criteria |
|---|---|
| **A** | `allowed-tools` specified with only the tools the skill actually needs. Minimal permission surface. |
| **B** | `allowed-tools` specified but slightly broader than necessary (e.g., includes Bash when only Glob was needed). |
| **C** | `allowed-tools` not specified (unbounded) but the skill's instructions implicitly limit tool use. |
| **D** | No `allowed-tools` and the skill's instructions are broad enough to invoke arbitrary tools, or dangerous tools are granted without justification. |

**Checks:**
- Is `allowed-tools` present in the frontmatter?
- Does every listed tool get used in the instructions?
- Could any tool be removed without breaking the workflow?
- Are write/destructive tools (Write, Edit, Bash) justified by the skill's purpose?

---

## Dimension 6: Conflict Potential

How likely is this skill to compete with other installed skills for the same user queries?

| Rating | Criteria |
|---|---|
| **NONE** | No overlap with any indexed skill's description or trigger conditions. |
| **LOW** | Minor keyword overlap, but domain context makes disambiguation trivial (e.g., "deploy" in a GCP skill vs. a Vercel skill). |
| **MEDIUM** | Meaningful overlap exists — some ambiguous queries could route to either skill. Needs attention but not blocking. |
| **HIGH** | Two skills will frequently compete for the same query. One should be removed, merged, or have its triggers narrowed. |

**Checks:**
- Compare description keywords against all indexed skills
- Are there other skills in the same domain? If so, are boundaries clear?
- Could a user phrase a request that matches both skills equally well?
- If conflicts exist, which skill should "win" and can that be encoded in the descriptions?

---

## Dimension 7: Creole Fluency

Does the skill body follow the conventions of prompt form that models read best? If you maintain
your own prompt-form conventions doc, read it for the current list; the core conventions are:
labeled parts, bulk-before-ask, worked examples over
descriptions, explicit output shape, named referents over pronouns, affirmative constraints, the
why behind each constraint, register match, position-aware emphasis, rich context over terseness,
explicit success criteria, outs that degrade the claim not the delivery. Field-discovered
conventions: disqualify the decoy, stamp rules with their scar, bless the empty case,
failure-signature tables, inline output oracles, hard-stop turnstiles, coverage confession, flag
the load-bearing token.

| Score | Criteria |
|---|---|
| **A** | At most 1 violation among applicable conventions. Sections labeled, at least one worked example, success criteria stated, empty cases scripted, no unresolved pronouns. |
| **B** | 2–3 violations. Form is mostly right; a few buried constraints, bare negations, or missing examples. |
| **C** | 4–7 violations. Prose blends task/context/constraints; the model must infer the deliverable's shape; key constraints live mid-paragraph. |
| **D** | Unstructured prose throughout — the skill relies on the model reading it charitably. |

**Checks:**
- Are task / steps / constraints / success visually separated (headers, lists, tags)?
- Is there at least one worked example of the intended output where the output has a shape?
- Is the single most important constraint first or last, never mid-paragraph?
- Do negated instructions have a positive form where one exists?
- Does every constraint that could be misgeneralized carry its why?

---

## Cross-cutting check — outward text routes through your voice guide

If the skill produces text that leaves the machine as the user (messages, email replies, outreach
copy, public-page copy, team updates), and the user maintains a voice/style guide, the skill MUST
route that drafting through it (cite the file, run its pipeline). A drafting skill that ignores an
existing voice guide is an automatic C cap — this is how drafting skills end up shipping
`[FILL IN]` placeholders against standing doctrine.

## Overall Score

The overall score is NOT an average. It's a holistic judgment:

- **A**: Production-ready. Install without hesitation.
- **B**: Good skill with minor polish needed. Safe to install, worth refining later.
- **C**: Functional but has issues that will cause friction at scale. Fix before relying on it.
- **D**: Needs significant revision before it's useful. Do not install until fixed.

A single D in any dimension caps the overall at C. A single C caps the overall at B.
