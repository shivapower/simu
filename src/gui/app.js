// Connection states
const CONNECTION_STATES = [
    'Disconnected',
    'Connecting',
    'Connected',
    'Interrupted',
    'Reconnecting',
    'DisconnectingToReconnect',
    'Disconnecting'
];

// Application state
let transitionMatrix = {};
let currentEditCell = null;
let hasUnsavedChanges = false;

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    initializeDefaultMatrix();
    renderMatrix();
    setupEventListeners();
    validateMatrix();
});

// Initialize default transition matrix
function initializeDefaultMatrix() {
    CONNECTION_STATES.forEach(fromState => {
        transitionMatrix[fromState] = {};
        CONNECTION_STATES.forEach(toState => {
            transitionMatrix[fromState][toState] = {
                probability: fromState === toState ? 0.7 : (0.3 / (CONNECTION_STATES.length - 1)),
                minDwellTime: 1,
                maxDwellTime: 5
            };
        });
        // Normalize probabilities to sum to 1.0
        normalizeProbabilities(fromState);
    });
}

// Normalize probabilities for a state to sum to 1.0
function normalizeProbabilities(fromState) {
    const transitions = transitionMatrix[fromState];
    const sum = Object.values(transitions).reduce((acc, t) => acc + t.probability, 0);
    
    if (Math.abs(sum - 1.0) > 0.01) {
        Object.keys(transitions).forEach(toState => {
            transitions[toState].probability = transitions[toState].probability / sum;
        });
    }
}

// Render the transition matrix table
function renderMatrix() {
    const table = document.getElementById('transitionMatrix');
    table.innerHTML = '';
    
    // Create header row
    const headerRow = document.createElement('tr');
    const cornerCell = document.createElement('th');
    cornerCell.className = 'corner';
    cornerCell.textContent = 'FROM \\ TO';
    headerRow.appendChild(cornerCell);
    
    CONNECTION_STATES.forEach(state => {
        const th = document.createElement('th');
        th.className = 'to-state';
        th.textContent = state;
        headerRow.appendChild(th);
    });
    table.appendChild(headerRow);
    
    // Create data rows
    CONNECTION_STATES.forEach(fromState => {
        const row = document.createElement('tr');
        
        // Row header
        const rowHeader = document.createElement('th');
        rowHeader.className = 'from-state';
        rowHeader.textContent = fromState;
        row.appendChild(rowHeader);
        
        // Data cells
        CONNECTION_STATES.forEach(toState => {
            const cell = document.createElement('td');
            cell.className = 'matrix-cell';
            cell.dataset.from = fromState;
            cell.dataset.to = toState;
            
            const params = transitionMatrix[fromState][toState];
            const content = document.createElement('div');
            content.className = 'cell-content';
            
            const probability = document.createElement('div');
            probability.className = 'cell-probability';
            probability.textContent = `P: ${params.probability.toFixed(3)}`;
            
            const dwell = document.createElement('div');
            dwell.className = 'cell-dwell';
            dwell.textContent = `${params.minDwellTime}s - ${params.maxDwellTime}s`;
            
            content.appendChild(probability);
            content.appendChild(dwell);
            cell.appendChild(content);
            
            cell.addEventListener('click', () => openCellEditor(fromState, toState));
            
            row.appendChild(cell);
        });
        
        table.appendChild(row);
    });
}

// Open cell editor modal
function openCellEditor(fromState, toState) {
    currentEditCell = { fromState, toState };
    const params = transitionMatrix[fromState][toState];
    
    document.getElementById('modalTitle').textContent = `Edit: ${fromState} → ${toState}`;
    document.getElementById('probability').value = params.probability.toFixed(3);
    document.getElementById('minDwellTime').value = params.minDwellTime;
    document.getElementById('maxDwellTime').value = params.maxDwellTime;
    
    document.getElementById('cellModal').classList.add('active');
}

// Close cell editor modal
function closeCellEditor() {
    document.getElementById('cellModal').classList.remove('active');
    currentEditCell = null;
}

// Save cell changes
function saveCellChanges() {
    if (!currentEditCell) return;
    
    const { fromState, toState } = currentEditCell;
    const probability = parseFloat(document.getElementById('probability').value);
    const minDwellTime = parseFloat(document.getElementById('minDwellTime').value);
    const maxDwellTime = parseFloat(document.getElementById('maxDwellTime').value);
    
    // Validate inputs
    if (isNaN(probability) || probability < 0 || probability > 1) {
        alert('Probability must be between 0.0 and 1.0');
        return;
    }
    
    if (isNaN(minDwellTime) || minDwellTime <= 0) {
        alert('Min dwell time must be positive');
        return;
    }
    
    if (isNaN(maxDwellTime) || maxDwellTime <= 0) {
        alert('Max dwell time must be positive');
        return;
    }
    
    if (minDwellTime >= maxDwellTime) {
        alert('Min dwell time must be less than max dwell time');
        return;
    }
    
    // Update matrix
    transitionMatrix[fromState][toState] = {
        probability,
        minDwellTime,
        maxDwellTime
    };
    
    hasUnsavedChanges = true;
    renderMatrix();
    validateMatrix();
    closeCellEditor();
}

// Validate the entire matrix
function validateMatrix() {
    const errors = [];
    const statusElement = document.getElementById('validationStatus');
    const applyBtn = document.getElementById('applyBtn');
    
    CONNECTION_STATES.forEach(fromState => {
        let sum = 0;
        const transitions = transitionMatrix[fromState];
        
        CONNECTION_STATES.forEach(toState => {
            const params = transitions[toState];
            sum += params.probability;
            
            // Validate individual parameters
            if (params.probability < 0 || params.probability > 1) {
                errors.push(`${fromState} → ${toState}: Invalid probability`);
            }
            
            if (params.minDwellTime <= 0 || params.maxDwellTime <= 0) {
                errors.push(`${fromState} → ${toState}: Dwell times must be positive`);
            }
            
            if (params.minDwellTime >= params.maxDwellTime) {
                errors.push(`${fromState} → ${toState}: Min dwell time must be less than max`);
            }
        });
        
        // Check probability sum
        if (Math.abs(sum - 1.0) > 0.01) {
            errors.push(`${fromState}: Probabilities sum to ${sum.toFixed(4)} (expected 1.0)`);
            
            // Highlight invalid row
            const cells = document.querySelectorAll(`[data-from="${fromState}"]`);
            cells.forEach(cell => cell.classList.add('invalid'));
        } else {
            // Remove invalid highlighting
            const cells = document.querySelectorAll(`[data-from="${fromState}"]`);
            cells.forEach(cell => cell.classList.remove('invalid'));
        }
    });
    
    // Update validation status
    if (errors.length === 0) {
        statusElement.className = 'validation-status valid';
        statusElement.innerHTML = '<span class="status-icon">✓</span><span class="status-text">Valid configuration</span>';
        applyBtn.disabled = false;
    } else {
        statusElement.className = 'validation-status invalid';
        statusElement.innerHTML = `<span class="status-icon">✗</span><span class="status-text">${errors.length} error(s)</span>`;
        applyBtn.disabled = true;
        
        // Show first few errors
        if (errors.length <= 3) {
            statusElement.title = errors.join('\n');
        } else {
            statusElement.title = errors.slice(0, 3).join('\n') + `\n... and ${errors.length - 3} more`;
        }
    }
}

// Load configuration from file
function loadConfiguration() {
    const fileInput = document.getElementById('fileInput');
    fileInput.click();
}

// Handle file selection
document.getElementById('fileInput').addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const config = JSON.parse(e.target.result);

            // Validate config structure
            if (!config.version || config.version !== '1.0') {
                alert('Invalid configuration file: unsupported version');
                return;
            }

            // Handle both new and legacy config formats
            let transitions;
            if (config.simulation?.transitions) {
                transitions = config.simulation.transitions;
            } else if (config.transitions) {
                transitions = config.transitions;
            } else {
                alert('Invalid configuration file: missing transitions');
                return;
            }

            // Load transitions
            transitionMatrix = transitions;
            hasUnsavedChanges = false;
            renderMatrix();
            validateMatrix();

            alert('Configuration loaded successfully');
        } catch (error) {
            alert('Error loading configuration: ' + error.message);
        }
    };
    reader.readAsText(file);

    // Reset file input
    event.target.value = '';
});

// Save configuration to file
function saveConfiguration() {
    const config = {
        version: '1.0',
        transitions: transitionMatrix
    };
    
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'simulator-config.json';
    a.click();
    URL.revokeObjectURL(url);
    
    hasUnsavedChanges = false;
    alert('Configuration saved successfully');
}

// Apply changes (in a real implementation, this would send to the simulator)
function applyChanges() {
    alert('Configuration applied!\n\nIn a full implementation, this would send the configuration to the running simulator via IPC or API.');
    hasUnsavedChanges = false;
}

// Reset to default configuration
function resetToDefaults() {
    if (hasUnsavedChanges) {
        if (!confirm('You have unsaved changes. Reset to defaults?')) {
            return;
        }
    }
    
    initializeDefaultMatrix();
    renderMatrix();
    validateMatrix();
    hasUnsavedChanges = false;
}

// Setup event listeners
function setupEventListeners() {
    // Toolbar buttons
    document.getElementById('loadBtn').addEventListener('click', loadConfiguration);
    document.getElementById('saveBtn').addEventListener('click', saveConfiguration);
    document.getElementById('applyBtn').addEventListener('click', applyChanges);
    document.getElementById('resetBtn').addEventListener('click', resetToDefaults);
    
    // Modal buttons
    document.getElementById('closeModal').addEventListener('click', closeCellEditor);
    document.getElementById('cancelBtn').addEventListener('click', closeCellEditor);
    document.getElementById('saveCell').addEventListener('click', saveCellChanges);
    
    // Close modal on outside click
    document.getElementById('cellModal').addEventListener('click', (e) => {
        if (e.target.id === 'cellModal') {
            closeCellEditor();
        }
    });
    
    // Tab switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabName = btn.dataset.tab;
            
            // Update tab buttons
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            // Update tab content
            document.querySelectorAll('.tab-content').forEach(content => {
                content.classList.remove('active');
            });
            document.getElementById(tabName + 'Tab').classList.add('active');
        });
    });
    
    // Warn before leaving with unsaved changes
    window.addEventListener('beforeunload', (e) => {
        if (hasUnsavedChanges) {
            e.preventDefault();
            e.returnValue = '';
        }
    });
}
