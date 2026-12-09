import { useState } from 'react'
import { Box, Button, Chip, Collapse, Paper, Stack } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'

export default function KompaktAbschnitt({ titel, anzahl, children, aktionen, onDrop, farbe = 'divider', hinweis }) {
  const [offen, setOffen] = useState(false)
  return <Paper variant="outlined" onDragOver={onDrop ? (event) => { if (!event.dataTransfer.types.includes('application/x-sven-unteraufgabe')) event.preventDefault() } : undefined} onDrop={onDrop ? (event) => { event.preventDefault(); event.stopPropagation(); onDrop(event) } : undefined} sx={{ minWidth: 0, overflow: 'hidden', borderLeft: '3px solid', borderLeftColor: farbe }}>
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 0.75, py: 0.25 }}>
      <Button fullWidth onClick={() => setOffen(!offen)} aria-expanded={offen} startIcon={offen ? <ExpandLessIcon /> : <ExpandMoreIcon />} sx={{ justifyContent: 'flex-start', color: 'text.primary', minWidth: 0, textAlign: 'left', py: 0.75, overflowWrap: 'anywhere' }}>
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>{titel}</Box>
        {anzahl !== undefined && <Chip component="span" size="small" label={anzahl} sx={{ ml: 1, flexShrink: 0 }} />}
      </Button>
      {aktionen}
    </Stack>
    <Collapse in={offen} unmountOnExit><Box sx={{ p: { xs: 0.75, sm: 1.25 }, pt: 0.5 }}>{hinweis}{children}</Box></Collapse>
  </Paper>
}
