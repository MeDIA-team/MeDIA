import { createContext, useContext, useState, type ReactNode } from "react"

import { Button } from "./button"

/** The last press that opened or closed every item of a tree. The count tells a press from the press before. */
export interface TreeCommand {
  open: boolean
  count: number
}

const TreeCommandContext = createContext<TreeCommand | null>(null)

/**
 * Whether an item of a tree with items below is open, and the function that opens and
 * closes the item.
 *
 * The item follows a press on the buttons that open and close every item of its tree
 * (`useTreeButtons`). After such a press, a person still opens and closes one item.
 *
 * A tree shows the items below an item only while the item is open. Therefore, an item
 * that a tree shows for the first time after such a press starts with the state of the
 * press. After "open all", the items of every level are then open.
 *
 * @param first Whether the item is open before a press on the buttons of its tree.
 */
export function useTreeOpen(first: boolean): [boolean, (open: boolean) => void] {
  const command = useContext(TreeCommandContext)
  const [open, setOpen] = useState(command?.open ?? first)
  const [seen, setSeen] = useState(command?.count ?? 0)
  if (command !== null && command.count !== seen) {
    setSeen(command.count)
    setOpen(command.open)
  }
  return [open, setOpen]
}

/** Gives the last press on the buttons of a tree to the items of the tree. */
export function TreeItems({ command, children }: { command: TreeCommand | null, children: ReactNode }) {
  return <TreeCommandContext.Provider value={command}>{children}</TreeCommandContext.Provider>
}

/**
 * The two buttons that open and close every item of a tree, for the line of the name of
 * the tree. With many groups, a person sees every choice of the tree after one press, and
 * returns to the short tree after one press.
 *
 * @param name The name of the tree, for the names of the buttons.
 * @returns The buttons, and the last press, which `TreeItems` gives to the items of the tree.
 */
export function useTreeButtons(name: string): { buttons: ReactNode, command: TreeCommand | null } {
  const [command, setCommand] = useState<TreeCommand | null>(null)
  const press = (open: boolean): void => {
    setCommand({ open, count: (command?.count ?? 0) + 1 })
  }
  const buttons = (
    <span className="flex flex-none gap-1">
      <Button
        size="2xs"
        icon="list-chevrons-up-down"
        label={`Open all items of ${name}`}
        onPress={() => {
          press(true)
        }}
      />
      <Button
        size="2xs"
        icon="list-chevrons-down-up"
        label={`Close all items of ${name}`}
        onPress={() => {
          press(false)
        }}
      />
    </span>
  )
  return { buttons, command }
}
