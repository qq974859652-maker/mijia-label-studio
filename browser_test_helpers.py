"""Shared real-UI entry for isolated browser acceptance tests."""


def enter_workspace(page, sample=False):
    page.wait_for_function('typeof editorInitialized!=="undefined"&&editorInitialized&&projectReady', timeout=65000)
    if page.locator('#project-home').is_visible():
        existing = page.locator('#project-list [data-project-action="open"]')
        if existing.count():
            existing.first.click()
        else:
            page.locator('#new-project').click()
            page.locator('#new-project-name').fill('自动验收项目')
            page.locator('#create-project-confirm').click()
    page.wait_for_function('currentProject&&!boardBusy&&!loading')
    if sample and page.evaluate('canvas.getObjects().length===0'):
        page.locator('#templates .template-card[data-template-id="storage"] > button').first.click()
        page.wait_for_function('!boardBusy&&!loading&&canvas.getObjects().length===4')


def wait_workspace_saved(page):
    page.wait_for_function('!projectDirty&&!projectSaving', timeout=15000)
