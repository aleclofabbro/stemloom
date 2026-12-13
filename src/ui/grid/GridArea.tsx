// The seam for step 5: where the grid of tracks × sections and the player go.
// Library fragments already drag with their id (see library/fragmentDrag.ts).

export const GridArea = () => (
  <section class="grid-area" aria-label="Song">
    <div class="grid-area__empty">
      <p class="grid-area__title">Tracks × sections</p>
      <p>The grid and the player come next. Each fragment in the library can already be dragged.</p>
    </div>
  </section>
)
