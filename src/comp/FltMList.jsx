import { useEffect, useId, useRef, useState, useReducer } from 'preact/hooks'
import './FltMList.css'
import './ui.css'
import { setupTooltips, clearTooltips } from './ui'
/* Core functionality props:
   data = function or object that provides the items with ids and counts
          ATTN: every re-render will reload these data
   filter = reference to a Set() holding selected item indexes
          ATTN: when provided, every re-render will override internal selection state
   onApply= event handler to notify parent when a new filter is applied
        params: ( selIdxArray, [ fid ] )
        ATTN: this also triggers a re-render so if props.filter was given,
              is should be updated with the applied selection!
   updateFilter="yes/1/true" -- updates the Set given at props.filter when user selection
                         is applied
 Important props controlling display and some UI functionality:
   height, width : override dimensions
   type=
      toggle, htoggle : a non-collapsable, non-scrollable panel showing all items at once,
               with no footer section so items are highlighted/selected directly;
               htoggle arranges items horizontally (all in a single a row)
      tglist, faketoggle: is a no-footer item list (but still scrollable) that shows selections
                the same way like a toggle list and only allows multi-item selection with ctrl+click
   radio:  if this attr is present it makes the list behave like a "radio" button group,
           where only one item can be selected at a time (or none)
           tglist/faketoggle partially implements this functionality
   horiz : show items in a horizontal list (impractical for more than a few items)
   undo : if present, show a "undo" button to restore previous selection (only for non-toggle lists)
   title : provide a different title caption than the id of the component
   sort : if present, sort decreasingly by counts
   notitleclick : if present, click on title caption does not collapse (for collapsible)
   nocollapse: prevent collapsing, hide collapse icon
   nobars : if provided, disable display of count bars for each item

 Special case: ageRange prop can be used with an 'age' panel to show 'ageRange'
    when there is no age bin selection but ageRange is set.
    This makes the component "read-only" except for the "dismiss/clear" button
    which allows the user to clear that age range and resume age bin selection

 CSS classes:
   class="fl-shad"      : floating panels with shadow
   class="fl-inset"     : inset panels, no shadow, flat title
   class = "lg-shrink"  : smaller item fonts (e.g. for protocol toggler)

*/

// add more elements here if needed:
const id2name = { dx : "Diagnosis", age: "Age", race: "Ancestry",
    reg : "Brain region", sex: "Sex" , dset: " Datasets ",
    proto : "Protocol", pub : "Public" };

//filtering multi-select list component
//props = { id, type, width, height, horiz, toggle, htoggle, nocollapse, data, filter, onApply}

/* props.getData should be or return an array of
   [ itemLabel, itemBadgeValue, lockStatus, item_index, itemOrigCounts, tooltip_fullname ]
        0            1               2           3           4             5
  is 2nd param is given to , the list should have only items with itemOrigCounts > 0
*/

//------------ utility functions which should be in a commonly sourced file
// (works for array equality as well)
function objEq(a, b) {
  if (Object.keys(a).length!==Object.keys(b).length) return false
  for (let k in a)
    if (a[k]!==b[k]) return false
  return true
}

export function FltMList(props) {
  const panel = useRef(null)
  const list = useRef(null)
  const selection = useRef({onlyStates:{}, appliedStates:{}, initialized:false}).current
  const [, forceUpdate] = useReducer(n => n + 1, 0)
  const [expanded, setExpanded] = useState(true)
  const [lastFocused, setLastFocused] = useState(null)
  const [overflow, setOverflow] = useState({above:false, below:false})
  const listId = useId()
  const fid = props.id
  const fakeToggle = props.type === 'tglist' || props.type === 'faketoggle'
  const isToggle = fakeToggle || props.type?.includes('toggle')
  const isRadio = props.radio || fakeToggle
  const isHoriz = props.type === 'htoggle' || props.horiz
  const noCollapse = isToggle || props.nocollapse !== undefined || props.noCollapse !== undefined
  const titleNoClick = noCollapse || props.notitleclick
  const dtFilter = typeof props.filter === 'function' ? props.filter(fid) : props.filter
  const showAgeRange = fid === 'age' && props.ageRange?.length === 2
  const caption = props.title === undefined ? (id2name[fid] || fid) : props.title
  const panelLabel = (typeof caption === 'string' && caption.trim()) || id2name[fid] || fid
  const data = typeof props.data === 'function' ? props.data(fid) : props.data
  const items = (data || [
    ['Item-one', 101, 2, 15, 1000, 'This is item-1'],
    ['Item-two', 202, 1, 42, 2000, 'This is item-2'],
    ['Item-three', 303, 2, 33, 3000, 'This is item-3'],
    ['Item-four', 404, 2, 14, 4000, 'This is item-4'],
    ['Item-five', 508, 2, 52, 5000, 'This is item-5'],
    ['Item-six', 803, 1, 83, 3000, 'This is item-6'],
    ['Item-seven', 704, 2, 74, 4000, 'This is item-7'],
    ['Item-eight', 608, 2, 63, 5000, 'This is item-8']
  ]).slice()
  if (props.sort) items.sort((a,b) => b[1] - a[1])
  const maxCount = items.reduce((max, item) => Math.max(max, item[1]), 0)
  const tabStop = items.some(item => item[3] === lastFocused) ? lastFocused : items[0]?.[3]

  if (dtFilter) {
    selection.appliedStates = Object.fromEntries(Array.from(dtFilter, id => [id, 1]))
    if (!selection.initialized) selection.onlyStates = {...selection.appliedStates}
  }
  if (items.length) selection.initialized = true

  const changed = !objEq(selection.appliedStates, selection.onlyStates)
  const count = Object.keys(selection.onlyStates).length

  useEffect(() => {
    const root = panel.current
    setupTooltips(root)
    return () => clearTooltips(root)
  }, [])

  useEffect(() => {
    if (isHoriz || !expanded) return
    const scroller = list.current
    measureOverflow(scroller)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measureOverflow(scroller))
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [expanded, isHoriz, items.length, props.height])

  function measureOverflow(scroller) {
    const above = scroller.scrollTop > 1
    const below = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1
    setOverflow(current => current.above === above && current.below === below ? current : {above, below})
  }

  function focusListAfterControl(e) {
    // apply, undo, or clearing a chip can remove the focused button
    if (e?.detail !== 0) return
    requestAnimationFrame(() => {
      const root = panel.current
      const target = list.current?.offsetParent
        ? list.current.querySelector('.lg-item[tabindex="0"]')
        : root?.querySelector('.coll-glyph')
      target?.focus()
    })
  }

  function applyFilter(e) {
    selection.appliedStates = {...selection.onlyStates}
    if (dtFilter && props.updateFilter) {
      dtFilter.clear()
      Object.keys(selection.onlyStates).map(Number).forEach(id => dtFilter.add(id))
    }
    props.onApply?.(selection.onlyStates, fid)
    if (!Object.keys(selection.onlyStates).length) setExpanded(true)
    forceUpdate()
    focusListAfterControl(e)
  }

  function clearFilter(e) {
    if (showAgeRange) props.ageRange.length = 0
    selection.onlyStates = {}
    applyFilter(e)
  }

  function undoSelection(e) {
    selection.onlyStates = {...selection.appliedStates}
    forceUpdate()
    focusListAfterControl(e)
  }

  function removeChip(e, id) {
    delete selection.onlyStates[id]
    forceUpdate()
    focusListAfterControl(e)
  }

  function selectItem(id, multi) {
    if (showAgeRange) {
      props.onNoClickInfo?.(fid, 'age-range')
      return
    }
    const selected = selection.onlyStates[id]
    const canDeselect = !isRadio || (fakeToggle && (Object.keys(selection.onlyStates).length === 1 || multi))
    if (selected && canDeselect) {
      delete selection.onlyStates[id]
    } else {
      if (isRadio && !(fakeToggle && multi)) selection.onlyStates = {}
      selection.onlyStates[id] = 1
    }
    props.onClickItem?.(id, fid, Object.keys(selection.onlyStates))
    forceUpdate()
  }

  function onItemKeyDown(e, id, index) {
    if (fakeToggle && (e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      if (!e.repeat) selectItem(id, true)
      return
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return
    let next = index
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = items.length - 1
    else if (e.key === 'ArrowUp' || (isHoriz && e.key === 'ArrowLeft')) next--
    else if (e.key === 'ArrowDown' || (isHoriz && e.key === 'ArrowRight')) next++
    else return

    e.preventDefault()
    const target = list.current.querySelectorAll('.lg-item')[Math.max(0, Math.min(items.length - 1, next))]
    target?.focus({preventScroll:true})
    target?.scrollIntoView({block:'nearest', inline:'nearest'})
  }

  function renderItem(item, index) {
    const [label, value, access, id] = item
    const selected = Boolean(selection.onlyStates[id])
    const applied = Boolean(selection.appliedStates[id])
    const itemType = isHoriz ? 'lg-item-h' : fid === 'proto' ? 'lg-it-proto' : ''
    const classes = ['lg-item', 'd-flex', 'justify-content-between', itemType,
      selected && 'lg-sel', selected && changed && 'lg-sel-ch', applied && 'lg-applied'].filter(Boolean).join(' ')
    const showBars = !isHoriz && props.nobars === undefined
    return (
      <li key={id}>
        <button type="button" data-id={id} class={classes} aria-pressed={selected}
          aria-label={`${label}, ${value}${access === 1 ? ', restricted' : ''}`}
          aria-disabled={showAgeRange || undefined} tabIndex={tabStop === id ? 0 : -1}
          onFocus={() => setLastFocused(id)} onKeyDown={e => onItemKeyDown(e, id, index)}
          onClick={e => selectItem(id, e.ctrlKey || e.metaKey)}>
          <span class="lg-item-th">
            {access > 0 && <span class={access === 1 ? 'lg-item-lock' : 'lg-item-pub'} aria-hidden="true" />}
            {label}
          </span>
          {isHoriz && <span class="lg-spacer" />}
          <span class="lg-item-counts">
            {showBars && <span class="lg-item-bar">
              <span class="lg-item-bar-v" style={{width:`${maxCount ? Math.round(value * 100 / maxCount) : 0}%`}} />
            </span>}
            <span class={`badge-primary badge-pill lg-count${value === 0 ? ' lg-count-0' : ''}`}>{value}</span>
          </span>
        </button>
      </li>
    )
  }

  function toggleCollapse() {
    setExpanded(value => !value)
  }

  let ageCaption
  if (showAgeRange) {
    const [min, max] = props.ageRange
    ageCaption = min < 0 && max < 0
      ? `${Math.round(min * 52 + 40)} - ${Math.round(max * 52 + 40)} PCW`
      : `${min} - ${max}`
  }

  return (
    <div ref={panel} id={fid}
      class={`noselect lg-panel lg-filter${isToggle || !expanded ? ' lg-collapsed' : ''}${props.class ? ` ${props.class}` : ''}`}
      style={{width:props.width || 'auto'}}>
      <div class={`lg-title${fid === 'dset' ? ' lg-dset-title' : ''}`}>
        <div class="lg-title-start">
          <span class={titleNoClick ? 'lg-tcaption' : 'lg-tcaption lg-clickable'}
            onClick={titleNoClick ? undefined : toggleCollapse}>{caption}</span>
          {isToggle && count > 0 && Object.keys(selection.appliedStates).length > 0 && (
            <button type="button" class="lg-tdismiss lg-plain-button" aria-label={`Clear ${panelLabel} selection`}
              onClick={clearFilter}>&#x2715;</button>
          )}
        </div>
        <div class="lg-title-actions">
          {!isToggle && props.undo && changed && Object.keys(selection.appliedStates).length > 0 && (
            <button type="button" class="btn-undo" aria-label={`Undo ${panelLabel} changes`} onClick={undoSelection}>
              <span class="btn-undo-icon" aria-hidden="true" />
            </button>
          )}
          {changed && (
            <button type="button" class="lg-apply" style={{display:'inline'}}
              aria-label={count ? `Apply ${panelLabel} filter` : `Apply cleared ${panelLabel} filter`} onClick={applyFilter}>
              {count ? 'Apply' : <span aria-hidden="true">&#x2715;</span>}
            </button>
          )}
          {!noCollapse && (
            <button type="button" class="coll-glyph lg-plain-button" aria-expanded={expanded} aria-controls={listId}
              aria-label={`${expanded ? 'Collapse' : 'Expand'} ${panelLabel}`} onClick={toggleCollapse} />
          )}
        </div>
      </div>

      <div class={`lg-lst${isToggle ? ' lg-tlst' : ''}`} hidden={!expanded}>
        <div class="lg-viewport">
          <ul id={listId} ref={list} role="list" aria-label={`${panelLabel} choices`}
            class={isToggle ? `lg-toggler${isHoriz ? ' d-flex justify-content-around' : ''}` : 'lg-scroller'}
            onScroll={isHoriz ? undefined : e => measureOverflow(e.currentTarget)}
            style={!isToggle || fakeToggle ? {maxHeight:props.height || '8.6rem'} : undefined}>
            {items.map(renderItem)}
          </ul>
          {!isHoriz && overflow.above && <div class="lg-topshade" aria-hidden="true" />}
          {!isHoriz && overflow.below && <div class="lg-bottomshade" aria-hidden="true" />}
        </div>
        {!isHoriz && (overflow.above || overflow.below) && (
          <div class="lg-overflow-cues" aria-hidden="true">
            {overflow.above && <span>&uarr; More above</span>}
            {overflow.below && <span>More below &darr;</span>}
          </div>
        )}
      </div>

      {!isToggle && (count > 0 || showAgeRange) && (
        <div class="lg-only">
          <button type="button" class="lg-only-lb lg-plain-button" data-toggle="tooltip" title="Dismiss selection"
            aria-label={`Clear ${panelLabel} selection`} onClick={clearFilter}>&#x2715;</button>
          {items.filter(item => selection.onlyStates[item[3]]).map(([label, , , id]) => (
            <button key={id} type="button" class={`lg-only-item${changed ? ' lg-only-item-ch' : ''}`}
              aria-label={`Remove ${label} from ${panelLabel} selection`}
              onClick={e => removeChip(e, id)}>{label}</button>
          ))}
          {showAgeRange && count === 0 && (
            <button type="button" class="lg-only-item" aria-label="Dismiss age range" onClick={clearFilter}>
              {ageCaption}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
