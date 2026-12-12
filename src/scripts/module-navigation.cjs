exports.chooseModule=async function chooseModule(page,name){
 const home=page.getByRole('main',{name:'慧学 首页'});
 await home.or(page.getByRole('button',{name:'返回首页',exact:true})).first().waitFor({state:'visible'});
 if(!await home.isVisible())await page.getByRole('button',{name:'返回首页',exact:true}).click();
 await home.getByRole('button',{name,exact:true}).click();
};
