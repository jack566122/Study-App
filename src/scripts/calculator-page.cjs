exports.chooseCalculator=async function chooseCalculator(page,name){
 await page.getByRole('combobox',{name:'选择计算器小模块',exact:true}).click();
 await page.getByRole('option',{name,exact:true}).click();
};
exports.calculatorOptions=async function calculatorOptions(page){
 const trigger=page.getByRole('combobox',{name:'选择计算器小模块',exact:true});
 await trigger.click();
 const labels=await page.getByRole('listbox',{name:'选择计算器小模块',exact:true}).getByRole('option').allTextContents();
 await trigger.press('Escape');
 return labels;
};
