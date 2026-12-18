import {readPublishedContent} from '../lib/content';
import Home from './home';
export default async function Page(){return <Home content={await readPublishedContent()}/>}
