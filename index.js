inject.addEventListener('click', (e) => injectContentScript())

async function injectContentScript() {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    })
    await chrome.scripting.executeScript({
      target: {
        tabId: tab.id
      },
      files: [
        'content_scripts/replicator.js'
      ]
    })
    return {
      success: true
    }
  } catch (error) {
    return {
      success: false,
      error: error.message
    }
  }
}
