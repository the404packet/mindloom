const TOUR_SEEN_KEY = 'mindloom_tour_seen';

const STEPS = [
  {
    // No element → centered modal-style intro
    popover: {
      title: 'Welcome to mindloom 🌱',
      description:
        'Take 60 seconds to see how it works. You can skip anytime, or skip individual steps.',
      side: 'center',
      align: 'center',
    },
  },
  {
    element: '#sidebar',
    popover: {
      title: 'Your maps live here',
      description:
        'Every map you create shows up in this sidebar. Group related maps into folders — drop a map onto a folder to move it.',
      side: 'right',
      align: 'start',
    },
  },
  {
    element: '#newMapBtn',
    popover: {
      title: 'Start a new map',
      description:
        "Click here to create a new mind map. You'll pick a name, a folder, and a starting layout.",
      side: 'right',
      align: 'start',
    },
  },
  {
    element: '#canvasViewport',
    popover: {
      title: 'This is your workspace',
      description:
        'Ideas live as nodes. Drag to pan. Scroll to zoom. Double-click empty space to recentre.',
      side: 'bottom',
      align: 'center',
    },
  },
  {
    element: '.mm-node.level-0',
    popover: {
      title: 'Every map has a centre',
      description:
        'Double-click the root node to rename it. Select any node to see its tools light up below.',
      side: 'bottom',
      align: 'center',
    },
  },
  {
    element: '#toolbar',
    popover: {
      title: 'The toolbar is contextual',
      description:
        'Everything here acts on the currently selected node. Add a subtopic, a sibling, a colour, notes, a link to another map.',
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '#tbAddSub',
    popover: {
      title: 'The two shortcuts that matter',
      description:
        "Press Tab on a selected node to add a child. Press Enter to add a sibling. That's 90% of mind mapping.",
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '#tbColor',
    popover: {
      title: 'Colour-code your ideas',
      description:
        'Pick from 18 presets or a custom hex. Use colour to show themes, priority, or status.',
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '#tbNotes',
    popover: {
      title: 'Notes hold the detail',
      description:
        'Keep node labels short and put the full thought in markdown notes. They render properly in the preview tab.',
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '#layoutSelect',
    popover: {
      title: 'Switch layouts anytime',
      description:
        "Star, downward tree, or right-facing tree. Your map re-arranges itself; your content doesn't change.",
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '#searchInput',
    popover: {
      title: 'Search & undo',
      description:
        'Search across every node with Ctrl+F. Undo and redo work everywhere — creating, editing, moving nodes.',
      side: 'bottom',
      align: 'end',
    },
  },
  {
    element: '#exportBtn',
    popover: {
      title: 'Save & share',
      description:
        'Export as JSON (for re-importing here), PNG (for sharing an image), or the whole folder as a ZIP.',
      side: 'right',
      align: 'start',
    },
  },
  {
    // No element → outro
    popover: {
      title: "You're all set 🎉",
      description: 'Click the ? button in the topbar anytime to see this tour again.',
      side: 'center',
      align: 'center',
    },
  },
];

export function startTour(options) {
  var auto = options && options.auto;

  if (!window.driver || !window.driver.js || !window.driver.js.driver) {
    console.warn('mindloom: tour library not loaded');
    return;
  }

  var driverObj = window.driver.js.driver({
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    nextBtnText: 'Next →',
    prevBtnText: '← Back',
    doneBtnText: 'Got it',
    allowClose: true, // × button in the corner
    overlayColor: 'rgba(9, 9, 11, 0.75)',
    stagePadding: 6,
    stageRadius: 10,
    popoverClass: 'mindloom-tour-popover',
    steps: STEPS,
    onDestroyed: function () {
      localStorage.setItem(TOUR_SEEN_KEY, '1');
    },
  });

  driverObj.drive();
}

/**
 * True if the tour should pop up automatically on this visit.
 * Never true in test mode (?test=1), or once the user has seen it.
 */
export function shouldAutoStartTour() {
  if (new URLSearchParams(location.search).has('test')) {
    return false;
  }
  try {
    return !localStorage.getItem(TOUR_SEEN_KEY);
  } catch (e) {
    return false;
  }
}

/**
 * Reset the "seen" flag. Call this from a dev console or a "reset tours" button.
 */
export function resetTourSeen() {
  try {
    localStorage.removeItem(TOUR_SEEN_KEY);
  } catch (e) {}
}

// In src/tour.js
export function promptForTour() {
  // Only in first visit, not in test mode
  var wrap = document.createElement('div');
  wrap.className = 'tour-prompt-overlay';
  wrap.innerHTML =
    '<div class="tour-prompt-card">' +
    '<h3>Welcome to mindloom 🌱</h3>' +
    '<p>Want a quick 60-second tour?</p>' +
    '<div class="tour-prompt-actions">' +
    '<button class="btn-ghost" data-choice="skip">Skip</button>' +
    '<button class="btn-primary" data-choice="start">Start tour</button>' +
    '</div>' +
    '</div>';
  document.body.appendChild(wrap);

  function finish(choice) {
    wrap.remove();
    localStorage.setItem('mindloom_tour_seen', '1');
    if (choice === 'start') {
      startTour();
    }
  }
  wrap.addEventListener('click', function (e) {
    var b = e.target.closest('[data-choice]');
    if (b) {
      finish(b.dataset.choice);
    }
  });
}
