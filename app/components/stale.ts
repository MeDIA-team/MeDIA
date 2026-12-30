/**
 * The classes of a part that shows numbers or rows of the result on the page.
 *
 * While a view waits for another result, the part is pale, so that a person sees that
 * the part belongs to the result before the change. The choices and the conditions of a
 * view change at once, so they are not pale. A wait that ends soon changes nothing, so
 * that a view with a fast answer does not flicker.
 *
 * The part is inside the element with the class `group/view`, which has `aria-busy`
 * while the view waits.
 */
export const STALE = "transition-opacity group-aria-busy/view:opacity-60 group-aria-busy/view:delay-150"
