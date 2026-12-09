// Developer test: the guided face capture with whatever camera the browser gives (fake camera in headless Chrome).
import { render } from 'preact'
import '../src/styles.css'
import { FaceCapture } from '../src/screens/FaceScreens'
render(<div class="content"><FaceCapture useFront={true} doneLabel="Save" busy={false} onDone={() => undefined} /></div>, document.getElementById('app')!)
