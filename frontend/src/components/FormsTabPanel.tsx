import { useEffect, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Radio,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DynamicFormOutlinedIcon from '@mui/icons-material/DynamicFormOutlined';
import LayersClearOutlinedIcon from '@mui/icons-material/LayersClearOutlined';
import { fetchFormFields } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { FormFieldItem } from '../types';

interface FormsTabPanelProps {
  fileId: string;
  selectedPage: number;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function FormsTabPanel({
  fileId,
  selectedPage,
  onEditOperation,
}: FormsTabPanelProps) {
  const [fields, setFields] = useState<FormFieldItem[]>([]);
  const [draftValues, setDraftValues] = useState<Record<string, string | boolean>>({});

  // New field creator
  const [newName, setNewName] = useState('custom_field');
  const [newType, setNewType] = useState('text');
  const [newOptions, setNewOptions] = useState('Option A, Option B, Option C');
  const [newBox, setNewBox] = useState({ x: 0.15, y: 0.52, width: 0.4, height: 0.05 });

  const busyMessage = useEditorStore((s) => s.busyMessage);

  useEffect(() => {
    let cancelled = false;
    fetchFormFields(fileId)
      .then((list) => {
        if (cancelled) return;
        setFields(list);
        const initial: Record<string, string | boolean> = {};
        for (const f of list) {
          initial[`${f.page}:${f.xref}`] = f.value;
        }
        setDraftValues(initial);
      })
      .catch(() => {
        if (!cancelled) {
          setFields([]);
          setDraftValues({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const handleSaveForm = () => {
    onEditOperation('fill_form', { values: draftValues }, 'Saved form field values');
  };

  return (
    <Stack spacing={1.5} data-testid="forms-tab-content">
      {/* 1. Detected AcroForm Fields */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <DynamicFormOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Fill Form Fields ({fields.length})
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          {fields.length === 0 ? (
            <Alert severity="info" data-testid="no-form-fields-alert" sx={{ fontSize: '0.8rem' }}>
              No AcroForm widgets detected. Create new fields below.
            </Alert>
          ) : (
            <Stack spacing={1.25} data-testid="form-fields-list">
              {fields.map((field) => {
                const key = `${field.page}:${field.xref}`;
                const val = draftValues[key];

                return (
                  <Paper key={key} variant="outlined" sx={{ p: 1.25 }}>
                    <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mb: 0.75 }}>
                      <Chip size="small" label={`P${field.page}`} sx={{ height: 18, fontSize: '0.68rem' }} />
                      <Chip size="small" variant="outlined" label={field.field_type} sx={{ height: 18, fontSize: '0.68rem' }} />
                      <Typography variant="caption" fontWeight={700} noWrap>
                        {field.field_name}
                      </Typography>
                    </Stack>

                    {field.field_type === 'checkbox' && (
                      <FormControlLabel
                        control={
                          <Checkbox
                            size="small"
                            checked={Boolean(val)}
                            onChange={(e) =>
                              setDraftValues({ ...draftValues, [key]: e.target.checked })
                            }
                            data-testid={`form-field-${field.field_name}`}
                          />
                        }
                        label={<Typography variant="body2">Checked</Typography>}
                      />
                    )}

                    {field.field_type === 'radio' && (
                      <FormControlLabel
                        control={
                          <Radio
                            size="small"
                            checked={Boolean(val)}
                            onChange={(e) =>
                              setDraftValues({ ...draftValues, [key]: e.target.checked })
                            }
                            onClick={() => {
                              if (val) setDraftValues({ ...draftValues, [key]: false });
                            }}
                            data-testid={`form-field-${field.field_name}`}
                          />
                        }
                        label={<Typography variant="body2">Selected</Typography>}
                      />
                    )}

                    {(field.field_type === 'combobox' || field.field_type === 'listbox') && (
                      <FormControl size="small" fullWidth>
                        <Select
                          value={String(val ?? '')}
                          onChange={(e) =>
                            setDraftValues({ ...draftValues, [key]: e.target.value })
                          }
                          data-testid={`form-field-${field.field_name}`}
                        >
                          {field.options.map((opt) => (
                            <MenuItem key={opt} value={opt}>
                              {opt}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    )}

                    {(field.field_type === 'text' || field.field_type === 'unknown') && (
                      <TextField
                        size="small"
                        fullWidth
                        value={String(val ?? '')}
                        onChange={(e) =>
                          setDraftValues({ ...draftValues, [key]: e.target.value })
                        }
                        inputProps={{ 'data-testid': `form-field-${field.field_name}` }}
                      />
                    )}
                  </Paper>
                );
              })}

              <Stack direction="row" spacing={1}>
                <Button
                  size="small"
                  variant="contained"
                  disabled={Boolean(busyMessage)}
                  data-testid="save-form-btn"
                  onClick={handleSaveForm}
                  fullWidth
                >
                  Save Values
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="warning"
                  startIcon={<LayersClearOutlinedIcon />}
                  disabled={Boolean(busyMessage)}
                  data-testid="flatten-form-btn"
                  onClick={() => onEditOperation('flatten_forms', {}, 'Flattened form fields')}
                  fullWidth
                >
                  Flatten
                </Button>
              </Stack>
            </Stack>
          )}
        </AccordionDetails>
      </Accordion>

      {/* 2. Create New Form Field */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Create Form Field
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <TextField
              size="small"
              label="Field name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              inputProps={{ 'data-testid': 'new-form-name-input' }}
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Field type</InputLabel>
              <Select
                label="Field type"
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                data-testid="new-form-type-select"
              >
                <MenuItem value="text">Text Field</MenuItem>
                <MenuItem value="checkbox">Checkbox</MenuItem>
                <MenuItem value="radio">Radio Button</MenuItem>
                <MenuItem value="combobox">Dropdown (ComboBox)</MenuItem>
                <MenuItem value="listbox">ListBox</MenuItem>
              </Select>
            </FormControl>

            {(newType === 'combobox' || newType === 'listbox') && (
              <TextField
                size="small"
                label="Options (comma-separated)"
                value={newOptions}
                onChange={(e) => setNewOptions(e.target.value)}
                inputProps={{ 'data-testid': 'new-form-options-input' }}
              />
            )}

            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="X %"
                value={Math.round(newBox.x * 100)}
                onChange={(e) =>
                  setNewBox({ ...newBox, x: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
              <TextField
                size="small"
                type="number"
                label="Y %"
                value={Math.round(newBox.y * 100)}
                onChange={(e) =>
                  setNewBox({ ...newBox, y: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
            </Stack>

            <Button
              size="small"
              variant="contained"
              disabled={!newName.trim() || Boolean(busyMessage)}
              data-testid="add-form-field-btn"
              onClick={() =>
                onEditOperation(
                  'add_form_field',
                  {
                    page: selectedPage,
                    field_name: newName.trim(),
                    field_type: newType,
                    box: newBox,
                    options: newOptions
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                  `Added ${newType} field "${newName.trim()}"`,
                )
              }
            >
              Add Field to Page {selectedPage}
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
