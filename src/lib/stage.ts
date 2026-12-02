/**
 * The library folder whose pictures are offered to customers as the surface round the card in the editor.
 * A picture filed in the occasion tree is offered on the cards of those places and everything under them; one filed nowhere on every card.
 */
export const STAGE_FOLDER = 'רקעי חלון עריכה';

/** one such surface as the customer's editor gets it */
export type StageBackground = { id: string; name: string; file: string };
