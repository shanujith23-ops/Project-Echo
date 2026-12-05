# Database Schema & Data Model (`DATABASE.md`)

All records are strictly partitioned by `workspaceId` and enforce role-based visibility (`Viewer` cannot retrieve `restricted: true` documents or chunks).

## Collections / Entities

### 1. `workspaces`
- `id`: string
- `name`: string
- `description`: string
- `isDemo`: boolean
- `createdAt`: ISO-8601 timestamp

### 2. `documents`
- `id`, `workspaceId`, `title`, `filename`, `fileType` (`pdf | docx | txt | manual`)
- `project`, `department`, `category`
- `version`: integer, `supersedesDocId`: optional string
- `restricted`: boolean (excluded from Viewer role)
- `isSimulatedDemo`: boolean
- `rawText`, `pageCount`, `chunkCount`, `status`, `retrievalCount`, `uploadedBy`, `createdAt`

### 3. `chunks`
- `id`, `workspaceId`, `docId`, `docTitle`, `filename`, `project`, `department`
- `pageNumber`: optional integer (preserved from PDF parsing)
- `chunkIndex`: integer
- `text`: string (~500–800 tokens with overlap)
- `tokenEstimate`: integer
- `embedding`: `number[]` (`gemini-embedding-2` vector)
- `restricted`: boolean, `isSimulatedDemo`: boolean, `createdAt`

### 4. `entities`
- `id`, `workspaceId`, `type` (`project | person | decision | problem | solution | proposal | commitment | event | outcome | relationship`)
- `name`, `summary`, `project`, `department`, `dateRecorded`, `status`, `ownerOrRole`, `confidence` (`High | Medium | Low`)
- `sourceDocId`, `sourceDocTitle`, `sourceChunkIds[]`
- `version`, `supersedesEntityId`, `conflictsWithEntityId`, `relatedTargetName`, `relationLabel`

### 5. `conflicts`
- `id`, `workspaceId`, `title`, `description`, `conflictType`
- `docAId`, `docATitle`, `docAExcerpt`, `docBId`, `docBTitle`, `docBExcerpt`
- `status` (`Open | Verified | Dismissed`), `label` (`"possible conflict – verify"`)

### 6. `unmadeDecisions`
- `id`, `workspaceId`, `title`, `project`, `department`, `originalDiscussionDate`
- `sourceDocId`, `sourceDocTitle`, `sourceChunkIds[]`
- `whyUnresolved`, `explicitPeopleOrTeams[]`, `suggestedNextAction`
- `status` (`Pending | Under Review | Resolved | Dismissed`), `assignedTo`, `resolutionNote`

### 7. `resurrectionItems`
- `id`, `workspaceId`, `originalIdea`, `project`, `department`, `originalDate`
- `rejectionReason`, `constraintsAtTime[]`, `sourceDocId`, `sourceDocTitle`, `sourceChunkIds[]`
- `whatChanged`, `whyItMattersNow`, `triggerDocId`, `triggerDocTitle`, `evidenceNote`, `uncertaintyNote`
- `status` (`Dormant | Flagged | Reconsidered | Not Relevant`)

### 8. `regretAssessments`
- `id`, `workspaceId`, `proposalTitle`, `proposalText`, `project`
- `relatedHistoricalDecision`, `relatedOutcomeSummary`, `potentialRisk`
- `severity` (`Low | Medium | High`), `severityExplanation`, `evidenceStrength` (`Weak | Moderate | Strong`)
- `suggestedMitigation`, `citations[]`, `status` (`Pending Review | Accepted Warning | Dismissed`), `userAssessmentNote`

### 9. `consequences`
- `id`, `workspaceId`, `title`, `project`, `department`, `description`
- `lifecycleStage` (`Proposed | Reviewed | Accepted | Rejected | Modified | Implemented | Outcome Recorded | Lesson Preserved`)
- `decisionType`, `sourceModule`, `ownerRole`, `proposedDate`, `sourceDocId`, `sourceChunkIds[]`
- `outcome`: `{ result, measurableResults, advantages, disadvantages, unexpectedConsequences, lessonsLearned, evidenceType, supportingDocIds[], confirmedBy, confirmedAt }`
- `embedding`: `number[]` (embedded confirmed outcome for RAG & Regret retrieval)

### 10. `insights`, `discoveries`, `chatMessages`, `evalRuns`, `notifications`
- Partitioned by `workspaceId`, storing unified cross-module reports, proactive discoveries, multi-turn conversation history with thumbs up/down feedback, and evaluation metrics.
