// This is the extension point for the co-op story. It deliberately contains
// no chapters. The reducer runs on the server before a versioned save.
// Use only the supplied event and context. It may run again on a write race.
// Do not make network calls, read a clock, award credits, or mutate inputs.
export function newStory(){
  return {version:1,through:0,flags:{}}
}
export function advanceStory(previous,event,context){
  return {...previous,through:event.id}
}
// A future story may return {title, text, choices:[{id,label}]}.
// The client renders plain text. A host choice produces a story_choice
// event and is tied to the current version of the displayed card.
export function storyCard(state,context){
  return null
}
